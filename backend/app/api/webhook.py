import sys
from typing import Any, Optional

import httpx
from fastapi import APIRouter, Header, Request, Response
from pydantic import BaseModel

from app.config import get_settings
from app.services import telegram_parser

router = APIRouter()


# ── Telegram Update schema (only the fields we care about) ──────────────────

class TelegramUser(BaseModel):
    id: int
    first_name: Optional[str] = None
    username: Optional[str] = None


class TelegramChat(BaseModel):
    id: int


class TelegramMessage(BaseModel):
    message_id: int
    text: Optional[str] = None
    from_: Optional[TelegramUser] = None
    chat: TelegramChat

    model_config = {"populate_by_name": True}

    # Telegram sends the field as "from" which is a Python keyword.
    # We alias it so Pydantic maps it correctly.
    @classmethod
    def model_validate(cls, obj: Any, **kwargs):  # type: ignore[override]
        if isinstance(obj, dict) and "from" in obj:
            obj = dict(obj)
            obj["from_"] = obj.pop("from")
        return super().model_validate(obj, **kwargs)


class TelegramUpdate(BaseModel):
    update_id: int
    message: Optional[TelegramMessage] = None


# ── Endpoint ─────────────────────────────────────────────────────────────────

@router.post("/webhook/telegram")
async def telegram_webhook(
    request: Request,
    x_telegram_bot_api_secret_token: Optional[str] = Header(None),
):
    settings = get_settings()

    # Validate secret token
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

        reply_text = await telegram_parser.handle_update(text, telegram_user_id)

        await _send_message(
            bot_token=settings.telegram_bot_token,
            chat_id=chat_id,
            text=reply_text,
        )
    except Exception as exc:
        print(f"[webhook] unhandled error: {exc}", file=sys.stderr)

    return {"ok": True}


async def _send_message(bot_token: str, chat_id: int, text: str) -> None:
    url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
    payload = {
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "HTML",
    }
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.post(url, json=payload)
        if response.status_code != 200:
            print(
                f"[webhook] sendMessage failed: {response.status_code} {response.text}",
                file=sys.stderr,
            )
