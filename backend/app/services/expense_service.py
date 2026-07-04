import asyncio
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Optional

from app.database import get_supabase
from app.models.expense import ExpenseCreate, ExpenseResponse, ExpenseUpdate
from app.services.category_service import UnknownCategoryError, category_exists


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


async def get_by_short_id(user_id: str, short_id: str) -> Optional[ExpenseResponse]:
    """Look up an expense by full UUID or 8-char prefix, scoped to user_id.
    Web API passes full UUIDs (36 chars); Telegram bot passes short prefixes (8 chars).
    """
    client = get_supabase()
    is_full_uuid = len(short_id) == 36 and short_id.count("-") == 4

    if is_full_uuid:
        response = await asyncio.to_thread(
            lambda: client.table("expenses")
            .select("*")
            .eq("user_id", user_id)
            .eq("id", short_id)
            .is_("deleted_at", "null")
            .limit(1)
            .execute()
        )
    else:
        # Short prefix from Telegram bot — requires text cast + LIKE
        response = await asyncio.to_thread(
            lambda: client.table("expenses")
            .select("*")
            .eq("user_id", user_id)
            .filter("id::text", "like", f"{short_id}%")
            .is_("deleted_at", "null")
            .limit(1)
            .execute()
        )

    if not response.data:
        return None
    return _row_to_response(response.data[0])


async def update_expense(user_id: str, short_id: str, data: ExpenseUpdate) -> Optional[ExpenseResponse]:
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

    if not update_payload:
        return await get_by_short_id(user_id, short_id)

    client = get_supabase()
    is_full_uuid = len(short_id) == 36 and short_id.count("-") == 4

    def _do_update():
        q = client.table("expenses").update(update_payload).eq("user_id", user_id)
        if is_full_uuid:
            q = q.eq("id", short_id)
        else:
            q = q.filter("id::text", "like", f"{short_id}%")
        return q.is_("deleted_at", "null").execute()

    response = await asyncio.to_thread(_do_update)
    if not response.data:
        return None
    return _row_to_response(response.data[0])


async def soft_delete_expense(user_id: str, short_id: str) -> bool:
    client = get_supabase()
    is_full_uuid = len(short_id) == 36 and short_id.count("-") == 4

    def _do_delete():
        q = (
            client.table("expenses")
            .update({"deleted_at": datetime.now(timezone.utc).isoformat()})
            .eq("user_id", user_id)
        )
        if is_full_uuid:
            q = q.eq("id", short_id)
        else:
            q = q.filter("id::text", "like", f"{short_id}%")
        return q.is_("deleted_at", "null").execute()

    response = await asyncio.to_thread(_do_delete)
    return len(response.data) > 0
