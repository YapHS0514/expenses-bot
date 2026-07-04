import sys
from typing import Optional

import httpx
from fastapi import APIRouter, Header, Request, Response
from pydantic import BaseModel, Field

from app.config import get_settings
from app.services import telegram_parser

router = APIRouter()


class TelegramUser(BaseModel):
    id: int
    first_name: Optional[str] = None
    username: Optional[str] = None


class TelegramChat(BaseModel):
    id: int


class TelegramMessage(BaseModel):
    message_id: int
    text: Optional[str] = None
    # Telegram sends "from" which is a Python keyword — use alias
    from_: Optional[TelegramUser] = Field(None, alias="from")
    chat: TelegramChat

    model_config = {"populate_by_name": True}


class TelegramUpdate(BaseModel):
    update_id: int
    message: Optional[TelegramMessage] = None


@router.post("/webhook/telegram")
async def telegram_webhook(
    request: Request,
    x_telegram_bot_api_secret_token: Optional[str] = Header(None),
):
    settings = get_settings()

    if x_telegram_bot_api_secret_token != settings.telegram_webhook_secret:
        return Response(content='{"ok":false,"error":"forbidden"}', status_code=403)

    try:
        body = await request.json()
        update = TelegramUpdate.model_validate(body)

        if not update.message:
            return {"ok": True}

        message = update.message
        text = message.text or ""
        chat_id = message.chat.id
        telegram_user_id = message.from_.id if message.from_ else 0

        user_id = await telegram_parser.resolve_user_id_from_telegram(telegram_user_id)
        if user_id is None:
            await _send_message(settings.telegram_bot_token, chat_id, telegram_parser.NOT_LINKED_TEXT)
            return {"ok": True}

        reply_text = await telegram_parser.handle_update(text, telegram_user_id, user_id)
        await _send_message(settings.telegram_bot_token, chat_id, reply_text)
    except Exception as exc:
        print(f"[webhook] unhandled error: {exc}", file=sys.stderr)

    return {"ok": True}


async def _send_message(bot_token: str, chat_id: int, text: str) -> None:
    url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
    payload = {"chat_id": chat_id, "text": text, "parse_mode": "HTML"}
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.post(url, json=payload)
        if response.status_code != 200:
            print(
                f"[webhook] sendMessage failed: {response.status_code} {response.text}",
                file=sys.stderr,
            )
