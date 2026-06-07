import asyncio
from datetime import datetime
from decimal import Decimal
from typing import Optional

from app.database import get_supabase
from app.models.expense import ExpenseCreate, ExpenseResponse, ExpenseUpdate


def _row_to_response(row: dict) -> ExpenseResponse:
    return ExpenseResponse(
        id=row["id"],
        category=row["category"],
        amount=Decimal(str(row["amount"])),
        currency=row["currency"],
        description=row.get("description"),
        source=row["source"],
        telegram_user_id=row.get("telegram_user_id"),
        created_at=datetime.fromisoformat(row["created_at"].replace("Z", "+00:00"))
        if isinstance(row["created_at"], str)
        else row["created_at"],
        updated_at=datetime.fromisoformat(row["updated_at"].replace("Z", "+00:00"))
        if isinstance(row["updated_at"], str)
        else row["updated_at"],
    )


async def create_expense(data: ExpenseCreate) -> ExpenseResponse:
    client = get_supabase()
    payload = {
        "category": data.category,
        "amount": float(data.amount),
        "currency": data.currency,
        "description": data.description,
        "source": data.source,
        "telegram_user_id": data.telegram_user_id,
    }
    loop = asyncio.get_event_loop()
    response = await loop.run_in_executor(
        None,
        lambda: client.table("expenses").insert(payload).execute(),
    )
    return _row_to_response(response.data[0])


async def list_expenses(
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
        q = q.is_("deleted_at", "null")
        if category:
            q = q.eq("category", category)
        if currency:
            q = q.eq("currency", currency)
        if from_date:
            q = q.gte("created_at", from_date)
        if to_date:
            q = q.lte("created_at", to_date)
        q = q.order("created_at", desc=True)
        q = q.range(offset, offset + limit - 1)
        return q.execute()

    loop = asyncio.get_event_loop()
    response = await loop.run_in_executor(None, _query)
    rows = [_row_to_response(r) for r in response.data]
    total = response.count if response.count is not None else len(rows)
    return rows, total


async def get_by_short_id(short_id: str) -> Optional[ExpenseResponse]:
    client = get_supabase()

    def _query():
        return (
            client.table("expenses")
            .select("*")
            .filter("id::text", "like", f"{short_id}%")
            .is_("deleted_at", "null")
            .limit(1)
            .execute()
        )

    loop = asyncio.get_event_loop()
    response = await loop.run_in_executor(None, _query)
    if not response.data:
        return None
    return _row_to_response(response.data[0])


async def update_expense(short_id: str, data: ExpenseUpdate) -> Optional[ExpenseResponse]:
    existing = await get_by_short_id(short_id)
    if existing is None:
        return None

    update_payload: dict = {}
    if data.category is not None:
        update_payload["category"] = data.category
    if data.amount is not None:
        update_payload["amount"] = float(data.amount)
    if data.currency is not None:
        update_payload["currency"] = data.currency
    if data.description is not None:
        update_payload["description"] = data.description

    if not update_payload:
        return existing

    client = get_supabase()
    full_id = existing.id

    def _query():
        return (
            client.table("expenses")
            .update(update_payload)
            .eq("id", full_id)
            .execute()
        )

    loop = asyncio.get_event_loop()
    response = await loop.run_in_executor(None, _query)
    if not response.data:
        return None
    return _row_to_response(response.data[0])


async def soft_delete_expense(short_id: str) -> bool:
    existing = await get_by_short_id(short_id)
    if existing is None:
        return False

    client = get_supabase()
    full_id = existing.id

    def _query():
        return (
            client.table("expenses")
            .update({"deleted_at": datetime.utcnow().isoformat()})
            .eq("id", full_id)
            .execute()
        )

    loop = asyncio.get_event_loop()
    response = await loop.run_in_executor(None, _query)
    return len(response.data) > 0
