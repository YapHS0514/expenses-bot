import asyncio
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional

from app.database import get_supabase
from app.models.expense import ExpenseCreate, ExpenseResponse, ExpenseUpdate
from app.services.category_service import UnknownCategoryError, category_exists


def _is_full_uuid(value: str) -> bool:
    return len(value) == 36 and value.count("-") == 4


def _uuid_range_from_prefix(prefix: str) -> tuple[str, str]:
    """Bounds for `WHERE id BETWEEN lo AND hi` given an 8-char hex prefix.
    Postgres orders `uuid` values by their byte representation, which matches
    the canonical text order, so this uses the PK index without a text cast.
    The earlier `filter("id::text", "like", ...)` silently 500'd because
    supabase-py passes `id::text` as a literal column name, not a Postgres cast.
    """
    return (
        f"{prefix}-0000-0000-0000-000000000000",
        f"{prefix}-ffff-ffff-ffff-ffffffffffff",
    )


def _row_to_response(row: dict) -> ExpenseResponse:
    def _parse_dt(v):
        if isinstance(v, str):
            return datetime.fromisoformat(v.replace("Z", "+00:00"))
        return v

    return ExpenseResponse(
        id=row["id"],
        category=row["category"],
        amount=Decimal(str(row["amount"])),
        currency=row["currency"],
        description=row.get("description"),
        source=row["source"],
        telegram_user_id=row.get("telegram_user_id"),
        created_at=_parse_dt(row["created_at"]),
        updated_at=_parse_dt(row["updated_at"]),
    )


async def create_expense(user_id: str, data: ExpenseCreate) -> ExpenseResponse:
    if not await category_exists(user_id, data.category):
        raise UnknownCategoryError(f"Unknown category '{data.category}'")

    client = get_supabase()
    payload = {
        "user_id": user_id,
        "category": data.category,
        "amount": float(data.amount),
        "currency": data.currency,
        "description": data.description,
        "source": data.source,
        "telegram_user_id": data.telegram_user_id,
    }
    response = await asyncio.to_thread(
        lambda: client.table("expenses").insert(payload).execute()
    )
    return _row_to_response(response.data[0])


async def list_expenses(
    user_id: str,
    category: Optional[str] = None,
    currency: Optional[str] = None,
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    limit: int = 50,
    offset: int = 0,
) -> tuple[list[ExpenseResponse], int]:
    client = get_supabase()

    def _query():
        q = client.table("expenses").select("*", count="exact")
        q = q.eq("user_id", user_id)
        q = q.is_("deleted_at", "null")
        if category:
            q = q.eq("category", category)
        if currency:
            q = q.eq("currency", currency)
        if from_date:
            q = q.gte("created_at", from_date)
        if to_date:
            # to_date is a bare date (e.g. "2026-06-19"), which Postgres reads as
            # midnight UTC — comparing with lte excludes anything created later
            # that same day. Compare against the start of the next day instead.
            to_date_exclusive = (datetime.fromisoformat(to_date) + timedelta(days=1)).date().isoformat()
            q = q.lt("created_at", to_date_exclusive)
        q = q.order("created_at", desc=True)
        q = q.range(offset, offset + limit - 1)
        return q.execute()

    response = await asyncio.to_thread(_query)
    rows = [_row_to_response(r) for r in response.data]
    total = response.count if response.count is not None else len(rows)
    return rows, total


async def list_expenses_in_range(
    user_id: str, start_iso: str, end_iso: str
) -> list[ExpenseResponse]:
    """Every live expense with `start_iso <= created_at < end_iso`, oldest
    first. Bounds are timezone-aware ISO strings — the bot's /today and /month
    pass SGT day/month edges converted to UTC.
    """
    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("expenses")
        .select("*")
        .eq("user_id", user_id)
        .is_("deleted_at", "null")
        .gte("created_at", start_iso)
        .lt("created_at", end_iso)
        .order("created_at")
        .execute()
    )
    return [_row_to_response(r) for r in response.data]


async def find_candidates_by_short_id(
    user_id: str, short_id: str, limit: int = 10
) -> list[ExpenseResponse]:
    """Return every live expense whose UUID starts with `short_id` (up to
    `limit`), ordered newest-first. Callers disambiguate when >1 rows return
    and mutate via `get_by_id` / `soft_delete_by_id` using the picked full UUID.
    """
    client = get_supabase()

    def _query():
        q = (
            client.table("expenses")
            .select("*")
            .eq("user_id", user_id)
            .is_("deleted_at", "null")
        )
        if _is_full_uuid(short_id):
            q = q.eq("id", short_id)
        else:
            lo, hi = _uuid_range_from_prefix(short_id)
            q = q.gte("id", lo).lte("id", hi)
        return q.order("created_at", desc=True).limit(limit).execute()

    response = await asyncio.to_thread(_query)
    return [_row_to_response(r) for r in response.data]


async def get_by_short_id(user_id: str, short_id: str) -> Optional[ExpenseResponse]:
    """Legacy single-row lookup used by the web API (always full UUID) and by
    tests. Returns the first match — collision resolution is the bot layer's job.
    """
    matches = await find_candidates_by_short_id(user_id, short_id, limit=1)
    return matches[0] if matches else None


async def get_by_id(user_id: str, expense_id: str) -> Optional[ExpenseResponse]:
    """Fetch a live expense by full UUID, scoped to user_id."""
    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("expenses")
        .select("*")
        .eq("user_id", user_id)
        .eq("id", expense_id)
        .is_("deleted_at", "null")
        .limit(1)
        .execute()
    )
    if not response.data:
        return None
    return _row_to_response(response.data[0])


async def update_expense(
    user_id: str, short_id: str, data: ExpenseUpdate
) -> Optional[ExpenseResponse]:
    """Update by full UUID (web API) OR by short prefix if unambiguous.
    Ambiguous short prefixes return None — the Telegram bot handles that case
    via disambiguation before ever reaching this call with a full UUID.
    """
    update_payload: dict = {}
    if data.category is not None:
        if not await category_exists(user_id, data.category):
            raise UnknownCategoryError(f"Unknown category '{data.category}'")
        update_payload["category"] = data.category
    if data.amount is not None:
        update_payload["amount"] = float(data.amount)
    if data.currency is not None:
        update_payload["currency"] = data.currency
    if data.description is not None:
        update_payload["description"] = data.description

    target_id: Optional[str]
    if _is_full_uuid(short_id):
        target_id = short_id
    else:
        matches = await find_candidates_by_short_id(user_id, short_id, limit=2)
        if len(matches) != 1:
            return None
        target_id = matches[0].id

    if not update_payload:
        return await get_by_id(user_id, target_id)

    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("expenses")
        .update(update_payload)
        .eq("user_id", user_id)
        .eq("id", target_id)
        .is_("deleted_at", "null")
        .execute()
    )
    if not response.data:
        return None
    return _row_to_response(response.data[0])


async def soft_delete_expense(user_id: str, short_id: str) -> bool:
    """Delete by full UUID (web API) OR by unambiguous short prefix (bot).
    Ambiguous short prefixes return False so the bot can route through
    disambiguation instead of guessing which row to delete.
    """
    target_id: Optional[str]
    if _is_full_uuid(short_id):
        target_id = short_id
    else:
        matches = await find_candidates_by_short_id(user_id, short_id, limit=2)
        if len(matches) != 1:
            return False
        target_id = matches[0].id
    return await soft_delete_by_id(user_id, target_id)


async def soft_delete_by_id(user_id: str, expense_id: str) -> bool:
    """Direct delete by full UUID — used after the bot resolves a collision."""
    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("expenses")
        .update({"deleted_at": datetime.now(timezone.utc).isoformat()})
        .eq("user_id", user_id)
        .eq("id", expense_id)
        .is_("deleted_at", "null")
        .execute()
    )
    return len(response.data) > 0
