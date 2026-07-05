"""Telegram link-code flow.

Web user generates a code via the settings page → messages the shared
bot `/link CODE` → this module resolves the code to the user_id, links
the Telegram account, and deletes the code row. Fifteen-minute TTL,
single-use.
"""
import asyncio
import secrets
from datetime import datetime, timedelta, timezone
from enum import Enum
from typing import Optional

from app.database import get_supabase, get_supabase_for_user

# 32-char alphabet excluding visually ambiguous glyphs (0/O/1/I/L).
# Chosen so a user reading the code off a phone screen and typing it
# into Telegram from another device can't mis-transcribe.
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LEN = 8
TTL_MINUTES = 15


class LinkResult(str, Enum):
    LINKED = "linked"
    CODE_INVALID = "code_invalid"
    CODE_EXPIRED = "code_expired"
    ALREADY_LINKED = "already_linked"


def _new_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LEN))


async def generate_code(user_id: str) -> tuple[str, datetime]:
    """Insert a fresh code for this user. Retry once on the astronomically
    unlikely collision. Returns (code, expires_at)."""
    client = get_supabase()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=TTL_MINUTES)

    for _ in range(2):
        code = _new_code()
        try:
            await asyncio.to_thread(
                lambda: client.table("telegram_link_codes")
                .insert({
                    "code": code,
                    "user_id": user_id,
                    "expires_at": expires_at.isoformat(),
                })
                .execute()
            )
            return code, expires_at
        except Exception as exc:
            # PostgREST wraps unique-violation in a message string.
            if "duplicate key" in str(exc).lower() or "23505" in str(exc):
                continue
            raise

    raise RuntimeError("Failed to generate a unique code after retry")


async def consume_code(code: str, telegram_user_id: int) -> LinkResult:
    """Called from the webhook (service-role). Atomic-ish: look up code,
    check expiry, insert telegram_links row, delete code row.
    """
    # Service-role client — webhook has no user JWT and this must
    # bypass RLS both to look up other users' codes and to write into
    # telegram_links.
    client = get_supabase()

    def _lookup():
        return (
            client.table("telegram_link_codes")
            .select("user_id, expires_at")
            .eq("code", code)
            .limit(1)
            .execute()
        )

    lookup = await asyncio.to_thread(_lookup)
    if not lookup.data:
        return LinkResult.CODE_INVALID

    row = lookup.data[0]
    expires_at = datetime.fromisoformat(row["expires_at"].replace("Z", "+00:00"))
    if expires_at <= datetime.now(timezone.utc):
        # Fire-and-forget cleanup of the stale row.
        await asyncio.to_thread(
            lambda: client.table("telegram_link_codes").delete().eq("code", code).execute()
        )
        return LinkResult.CODE_EXPIRED

    user_id = row["user_id"]

    def _insert_link():
        return (
            client.table("telegram_links")
            .insert({"user_id": user_id, "telegram_user_id": telegram_user_id})
            .execute()
        )

    try:
        await asyncio.to_thread(_insert_link)
    except Exception as exc:
        # UNIQUE violation on telegram_user_id OR user_id (PK).
        if "duplicate key" in str(exc).lower() or "23505" in str(exc):
            return LinkResult.ALREADY_LINKED
        raise

    # Consume the code so it can't be reused.
    await asyncio.to_thread(
        lambda: client.table("telegram_link_codes").delete().eq("code", code).execute()
    )
    return LinkResult.LINKED


async def get_link_status(user_id: str) -> dict:
    """Return { linked, telegram_user_id? } for the current web user."""
    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("telegram_links")
        .select("telegram_user_id")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if response.data:
        return {"linked": True, "telegram_user_id": response.data[0]["telegram_user_id"]}
    return {"linked": False, "telegram_user_id": None}


async def unlink(user_id: str) -> bool:
    """Delete the user's telegram_links row. Returns True if a row was
    deleted, False if there was nothing to remove."""
    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("telegram_links").delete().eq("user_id", user_id).execute()
    )
    return bool(response.data)
