"""
Unit tests for app.services.category_service.

All Supabase calls are mocked via patching get_supabase — no live connection needed.
"""
from unittest.mock import MagicMock, patch

import pytest

from app.services import category_service
from app.services.category_service import CategoryExistsError

BASE = "app.services.category_service"
USER_ID = "00000000-0000-0000-0000-000000000001"


def _make_client(execute_return=None, execute_side_effect=None):
    """Build a MagicMock Supabase client whose chained query builder calls
    all return self, and `.execute()` returns/raises as configured."""
    client = MagicMock()
    table = client.table.return_value
    # Make every chainable method return the table mock itself
    for method in ("select", "insert", "delete", "update", "eq", "ilike", "order", "limit", "filter"):
        getattr(table, method).return_value = table

    if execute_side_effect is not None:
        table.execute.side_effect = execute_side_effect
    else:
        table.execute.return_value = execute_return

    return client


def _row(name="food", id_="c1a7e000-0000-0000-0000-000000000000", created_at="2024-01-01T00:00:00Z"):
    return {"id": id_, "name": name, "created_at": created_at}


# ── list_categories ───────────────────────────────────────────────────────────

async def test_list_categories_returns_sorted_items():
    response = MagicMock(data=[_row(name="facial"), _row(name="food")])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await category_service.list_categories(USER_ID)

    assert [c.name for c in result] == ["facial", "food"]
    client.table.assert_called_with("categories")
    client.table.return_value.eq.assert_any_call("user_id", USER_ID)


async def test_list_categories_empty():
    response = MagicMock(data=[])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await category_service.list_categories(USER_ID)

    assert result == []


# ── category_exists ───────────────────────────────────────────────────────────

async def test_category_exists_true():
    response = MagicMock(data=[_row(name="food")])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        assert await category_service.category_exists(USER_ID, "Food") is True


async def test_category_exists_false():
    response = MagicMock(data=[])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        assert await category_service.category_exists(USER_ID, "nonexistent") is False


async def test_category_exists_is_case_insensitive():
    response = MagicMock(data=[_row(name="food")])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        assert await category_service.category_exists(USER_ID, "FOOD") is True

    table = client.table.return_value
    # Last .eq call is the normalized name filter; user_id filter was earlier.
    table.eq.assert_any_call("user_id", USER_ID)
    table.eq.assert_called_with("name", "food")


# ── create_category ───────────────────────────────────────────────────────────

async def test_create_category_success():
    exists_response = MagicMock(data=[])
    insert_response = MagicMock(data=[_row(name="drinks")])
    client = _make_client(execute_side_effect=[exists_response, insert_response])

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await category_service.create_category(USER_ID, "  Drinks  ")

    assert result.name == "drinks"


async def test_create_category_duplicate_raises():
    exists_response = MagicMock(data=[_row(name="food")])
    client = _make_client(execute_side_effect=[exists_response])

    with patch(f"{BASE}.get_supabase", return_value=client):
        with pytest.raises(CategoryExistsError):
            await category_service.create_category(USER_ID, "food")


async def test_create_category_normalizes_name():
    exists_response = MagicMock(data=[])
    insert_response = MagicMock(data=[_row(name="drinks")])
    client = _make_client(execute_side_effect=[exists_response, insert_response])

    with patch(f"{BASE}.get_supabase", return_value=client):
        await category_service.create_category(USER_ID, "DRINKS")

    table = client.table.return_value
    table.insert.assert_called_with({"user_id": USER_ID, "name": "drinks"})


# ── delete_category ───────────────────────────────────────────────────────────

async def test_delete_category_success():
    response = MagicMock(data=[_row(name="drinks")])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        assert await category_service.delete_category(USER_ID, "drinks") is True


async def test_delete_category_not_found():
    response = MagicMock(data=[])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        assert await category_service.delete_category(USER_ID, "bogus") is False


async def test_delete_category_is_case_insensitive():
    response = MagicMock(data=[_row(name="drinks")])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        assert await category_service.delete_category(USER_ID, "DRINKS") is True

    table = client.table.return_value
    table.eq.assert_any_call("user_id", USER_ID)
    table.eq.assert_called_with("name", "drinks")


# ── rename_category ───────────────────────────────────────────────────────────

async def test_rename_category_ok():
    # 1st execute = category_exists check on the NEW name (must be empty)
    # 2nd execute = the actual UPDATE returning the renamed row
    exists_response = MagicMock(data=[])
    update_response = MagicMock(data=[_row(name="groceries")])
    client = _make_client(execute_side_effect=[exists_response, update_response])

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await category_service.rename_category(USER_ID, "Food", "Groceries")

    assert result is not None
    assert result.name == "groceries"
    table = client.table.return_value
    table.update.assert_called_with({"name": "groceries"})
    table.eq.assert_any_call("user_id", USER_ID)
    table.eq.assert_any_call("name", "food")


async def test_rename_category_missing_source_returns_none():
    # No collision on new name, but UPDATE affects zero rows (source missing)
    exists_response = MagicMock(data=[])
    update_response = MagicMock(data=[])
    client = _make_client(execute_side_effect=[exists_response, update_response])

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await category_service.rename_category(USER_ID, "bogus", "cafe")

    assert result is None


async def test_rename_category_conflict_raises():
    exists_response = MagicMock(data=[_row(name="drinks")])
    client = _make_client(execute_side_effect=[exists_response])

    with patch(f"{BASE}.get_supabase", return_value=client):
        with pytest.raises(CategoryExistsError):
            await category_service.rename_category(USER_ID, "food", "drinks")
