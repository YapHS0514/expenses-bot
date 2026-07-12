"""Per-user Telegram bot continuation store.

When /remove or /edit hits a short-UUID prefix collision, we can't finish
the action in one round-trip. We stash the pending intent here so the
follow-up /choose N knows which candidates it's picking from and what
to do with the pick. PK on telegram_user_id → a new pending command
UPSERTs, overwriting any earlier slot.
"""
import asyncio
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from app.database import get_supabase

PendingAction = Literal["remove", "edit_view", "edit_update"]

TTL = timedelta(minutes=15)


@dataclass
class PendingActionRow:
    action: PendingAction
    candidate_ids: list[str]
    edit_payload: Optional[dict]
    created_at: datetime


async def upsert_pending(
    telegram_user_id: int,
    action: PendingAction,
    candidate_ids: list[str],
    edit_payload: Optional[dict] = None,
) -> None:
    client = get_supabase()
    payload = {
        "telegram_user_id": telegram_user_id,
        "action": action,
        "candidate_ids": candidate_ids,
        "edit_payload": edit_payload,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    await asyncio.to_thread(
        lambda: client.table("bot_pending_actions")
        .upsert(payload, on_conflict="telegram_user_id")
        .execute()
    )


async def get_pending(telegram_user_id: int) -> Optional[PendingActionRow]:
    """Return the user's pending action if it exists AND is within TTL.
    Stale rows are treated as absent (they get overwritten on next upsert)."""
    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("bot_pending_actions")
        .select("*")
        .eq("telegram_user_id", telegram_user_id)
        .limit(1)
        .execute()
    )
    if not response.data:
        return None
    row = response.data[0]
    created_at = datetime.fromisoformat(row["created_at"].replace("Z", "+00:00"))
    if datetime.now(timezone.utc) - created_at > TTL:
        return None
    return PendingActionRow(
        action=row["action"],
        candidate_ids=list(row["candidate_ids"]),
        edit_payload=row.get("edit_payload"),
        created_at=created_at,
    )


async def clear_pending(telegram_user_id: int) -> None:
    client = get_supabase()
    await asyncio.to_thread(
        lambda: client.table("bot_pending_actions")
        .delete()
        .eq("telegram_user_id", telegram_user_id)
        .execute()
    )
