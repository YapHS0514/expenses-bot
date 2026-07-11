import asyncio
from datetime import datetime

from app.database import get_supabase
from app.models.category import CategoryResponse


class CategoryExistsError(Exception):
    """Raised when attempting to create a category whose name already exists for this user."""


class UnknownCategoryError(Exception):
    """Raised when an expense references a category that isn't in the user's managed list."""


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


async def list_categories(user_id: str) -> list[CategoryResponse]:
    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("categories")
        .select("*")
        .eq("user_id", user_id)
        .order("name")
        .execute()
    )
    return [_row_to_response(r) for r in response.data]


async def category_exists(user_id: str, name: str) -> bool:
    client = get_supabase()
    normalized = name.strip().lower()
    response = await asyncio.to_thread(
        lambda: client.table("categories")
        .select("id")
        .eq("user_id", user_id)
        .eq("name", normalized)
        .limit(1)
        .execute()
    )
    return len(response.data) > 0


async def create_category(user_id: str, name: str) -> CategoryResponse:
    normalized = name.strip().lower()
    if await category_exists(user_id, normalized):
        raise CategoryExistsError(f"Category '{normalized}' already exists")

    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("categories")
        .insert({"user_id": user_id, "name": normalized})
        .execute()
    )
    return _row_to_response(response.data[0])


async def rename_category(
    user_id: str, old_name: str, new_name: str
) -> CategoryResponse | None:
    old_norm = old_name.strip().lower()
    new_norm = new_name.strip().lower()

    if old_norm == new_norm:
        client = get_supabase()
        response = await asyncio.to_thread(
            lambda: client.table("categories")
            .select("*")
            .eq("user_id", user_id)
            .eq("name", old_norm)
            .limit(1)
            .execute()
        )
        if not response.data:
            return None
        return _row_to_response(response.data[0])

    if await category_exists(user_id, new_norm):
        raise CategoryExistsError(f"Category '{new_norm}' already exists")

    client = get_supabase()

    def _do_update():
        return (
            client.table("categories")
            .update({"name": new_norm})
            .eq("user_id", user_id)
            .eq("name", old_norm)
            .execute()
        )

    response = await asyncio.to_thread(_do_update)
    if not response.data:
        return None
    return _row_to_response(response.data[0])


async def delete_category(user_id: str, name: str) -> bool:
    client = get_supabase()
    normalized = name.strip().lower()

    def _do_delete():
        return (
            client.table("categories")
            .delete()
            .eq("user_id", user_id)
            .eq("name", normalized)
            .execute()
        )

    response = await asyncio.to_thread(_do_delete)
    return len(response.data) > 0
