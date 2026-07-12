import hmac
import logging
from typing import Optional

import httpx
from fastapi import APIRouter, Header, Request, Response
from pydantic import BaseModel, Field

from app.config import get_settings
from app.services import telegram_link, telegram_parser

logger = logging.getLogger(__name__)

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

    # Constant-time compare: prevents char-by-char timing attacks on the secret.
    received = x_telegram_bot_api_secret_token or ""
    if not hmac.compare_digest(received, settings.telegram_webhook_secret):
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

        # /link runs BEFORE the linked-user gate — it's how unlinked
        # users become linked. Any other command from an unlinked user
        # still hits NOT_LINKED_TEXT below.
        if text.startswith("/link "):
            code = text[len("/link "):].strip()
            reply = await _handle_link(code, telegram_user_id)
            await _send_message(settings.telegram_bot_token, chat_id, reply)
            return {"ok": True}
        if text.strip() == "/link":
            await _send_message(
                settings.telegram_bot_token,
                chat_id,
                "Usage: <code>/link YOUR_CODE</code>\nGenerate a code from the web app → Settings → Link Telegram.",
            )
            return {"ok": True}

        user_id = await telegram_parser.resolve_user_id_from_telegram(telegram_user_id)
        if user_id is None:
            await _send_message(settings.telegram_bot_token, chat_id, telegram_parser.NOT_LINKED_TEXT)
            return {"ok": True}

        reply_text = await telegram_parser.handle_update(text, telegram_user_id, user_id)
        await _send_message(settings.telegram_bot_token, chat_id, reply_text)
    except Exception:
        # Never let the bot go silent on a user — a mystery no-reply is worse
        # than a generic error message. The /remove short-UUID lookup bug (fixed
        # in expense_service) shipped because the swallowed 500 hid the failure.
        logger.exception("webhook unhandled error")
        try:
            body = await request.json()
            chat = body.get("message", {}).get("chat", {})
            chat_id_fallback = chat.get("id")
            if chat_id_fallback is not None:
                await _send_message(
                    settings.telegram_bot_token,
                    chat_id_fallback,
                    "❌ Something went wrong on our side. Please try again in a moment.",
                )
        except Exception:
            logger.exception("webhook fallback reply failed")

    return {"ok": True}


async def _handle_link(code: str, telegram_user_id: int) -> str:
    if not code:
        return "Usage: <code>/link YOUR_CODE</code>"
    result = await telegram_link.consume_code(code, telegram_user_id)
    if result == telegram_link.LinkResult.LINKED:
        return "✅ Linked! You can now log expenses via this bot."
    if result == telegram_link.LinkResult.CODE_INVALID:
        return "❌ That code is invalid. Generate a new one from the web app → Settings → Link Telegram."
    if result == telegram_link.LinkResult.CODE_EXPIRED:
        return "⏰ That code has expired. Generate a new one from the web app → Settings → Link Telegram."
    if result == telegram_link.LinkResult.ALREADY_LINKED:
        return "🔗 This Telegram account is already linked. Unlink from the web app first if you want to switch accounts."
    return "❌ Something went wrong. Please try again."


async def _send_message(bot_token: str, chat_id: int, text: str) -> None:
    url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
    payload = {"chat_id": chat_id, "text": text, "parse_mode": "HTML"}
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.post(url, json=payload)
        if response.status_code != 200:
            logger.warning(
                "sendMessage failed: %s %s", response.status_code, response.text
            )
