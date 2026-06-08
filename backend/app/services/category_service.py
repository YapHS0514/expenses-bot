import asyncio
from datetime import datetime

from app.database import get_supabase
from app.models.category import CategoryResponse


class CategoryExistsError(Exception):
    """Raised when attempting to create a category whose name already exists."""


class UnknownCategoryError(Exception):
    """Raised when an expense references a category that isn't in the managed list."""


def _row_to_response(row: dict) -> CategoryResponse:
    def _parse_dt(v):
        if isinstance(v, str):
            return datetime.fromisoformat(v.replace("Z", "+00:00"))
        return v

    return CategoryResponse(
        id=row["id"],
        name=row["name"],
        created_at=_parse_dt(row["created_at"]),
    )


async def list_categories() -> list[CategoryResponse]:
    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("categories").select("*").order("name").execute()
    )
    return [_row_to_response(r) for r in response.data]


async def category_exists(name: str) -> bool:
    client = get_supabase()
    normalized = name.strip().lower()
    response = await asyncio.to_thread(
        lambda: client.table("categories")
        .select("id")
        .eq("name", normalized)
        .limit(1)
        .execute()
    )
    return len(response.data) > 0


async def create_category(name: str) -> CategoryResponse:
    normalized = name.strip().lower()
    if await category_exists(normalized):
        raise CategoryExistsError(f"Category '{normalized}' already exists")

    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("categories").insert({"name": normalized}).execute()
    )
    return _row_to_response(response.data[0])


async def delete_category(name: str) -> bool:
    client = get_supabase()
    normalized = name.strip().lower()

    def _do_delete():
        return (
            client.table("categories")
            .delete()
            .eq("name", normalized)
            .execute()
        )

    response = await asyncio.to_thread(_do_delete)
    return len(response.data) > 0
