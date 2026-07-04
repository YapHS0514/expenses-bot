"""
Unit tests for telegram_parser.handle_update().

All Supabase/DB calls are mocked — tests run without any live connection.
"""
from decimal import Decimal
from unittest.mock import AsyncMock, patch

import pytest

from app.services.category_service import UnknownCategoryError
from tests.conftest import make_category, make_expense

# ── Helpers ───────────────────────────────────────────────────────────────────

BASE = "app.services.telegram_parser"
USER_ID = 99999
USER_UUID = "00000000-0000-0000-0000-000000000001"


async def parse(text: str, uid: int = USER_ID, currency: str = "SGD") -> str:
    """Run handle_update with DB mocked out. Returns the reply string."""
    from app.services.telegram_parser import handle_update

    with (
        patch(f"{BASE}.get_user_currency", AsyncMock(return_value=currency)),
        patch(f"{BASE}.toggle_currency", AsyncMock(return_value="MYR" if currency == "SGD" else "SGD")),
        patch(f"{BASE}.create_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.get_by_short_id", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.soft_delete_expense", AsyncMock(return_value=True)),
        patch(f"{BASE}.update_expense", AsyncMock(return_value=make_expense(
            category="transport", amount=Decimal("3.50"), description="bus"
        ))),
        patch(f"{BASE}.list_categories", AsyncMock(return_value=[
            make_category(name="food"), make_category(name="grocery"),
        ])),
        patch(f"{BASE}.create_category", AsyncMock(return_value=make_category(name="drinks"))),
        patch(f"{BASE}.delete_category", AsyncMock(return_value=True)),
    ):
        return await handle_update(text, uid, USER_UUID)


# ── Expense logging ────────────────────────────────────────────────────────────

async def test_log_expense_with_description():
    reply = await parse("/food 5.90 caifan")
    assert "5.90" in reply
    assert "SGD" in reply
    assert "FOOD" in reply
    assert "caifan" in reply
    assert "a3f7c2b" in reply  # short UUID in reply


async def test_log_expense_without_description():
    reply = await parse("/food 5.90")
    assert "5.90" in reply
    assert "FOOD" in reply
    # no stray "None" in reply
    assert "None" not in reply


async def test_log_expense_myr_currency():
    reply = await parse("/grab 12.50 airport", currency="MYR")
    assert "MYR" in reply
    assert "GRAB" in reply


async def test_log_expense_description_with_spaces():
    reply = await parse("/transport 2.10 mrt to work and back")
    assert "TRANSPORT" in reply
    assert "2.10" in reply


async def test_log_expense_integer_amount():
    reply = await parse("/shopping 50 ikea")
    assert "50" in reply
    assert "SHOPPING" in reply


async def test_log_expense_one_decimal():
    reply = await parse("/food 3.5 kaya toast")
    assert "3.5" in reply


# ── Currency toggle ────────────────────────────────────────────────────────────

async def test_change_currency_sgd_to_myr():
    reply = await parse("/change_currency", currency="SGD")
    assert "MYR" in reply


async def test_change_currency_myr_to_sgd():
    reply = await parse("/change_currency", currency="MYR")
    assert "SGD" in reply


async def test_change_currency_with_trailing_text():
    # Extra text after command should still work (startswith check)
    reply = await parse("/change_currency please", currency="SGD")
    assert "MYR" in reply


# ── Remove ────────────────────────────────────────────────────────────────────

async def test_remove_valid_uuid():
    reply = await parse("/remove uuid=a3f7c2b1")
    assert "deleted" in reply.lower() or "✅" in reply


async def test_remove_not_found():
    from app.services.telegram_parser import handle_update
    with (
        patch(f"{BASE}.soft_delete_expense", AsyncMock(return_value=False)),
        patch(f"{BASE}.get_user_currency", AsyncMock(return_value="SGD")),
        patch(f"{BASE}.toggle_currency", AsyncMock(return_value="MYR")),
        patch(f"{BASE}.create_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.get_by_short_id", AsyncMock(return_value=None)),
        patch(f"{BASE}.update_expense", AsyncMock(return_value=None)),
    ):
        reply = await handle_update("/remove uuid=deadbeef", USER_ID, USER_UUID)
    assert "not found" in reply.lower() or "❌" in reply


async def test_remove_missing_uuid():
    reply = await parse("/remove")
    assert "usage" in reply.lower() or "uuid" in reply.lower()


# ── Edit — view mode ──────────────────────────────────────────────────────────

async def test_edit_view_shows_current_values():
    reply = await parse("/edit uuid=a3f7c2b1")
    assert "food" in reply.lower()
    assert "5.90" in reply
    assert "caifan" in reply
    # Should show inline edit instruction
    assert "/edit uuid=" in reply


async def test_edit_view_not_found():
    from app.services.telegram_parser import handle_update
    with (
        patch(f"{BASE}.get_by_short_id", AsyncMock(return_value=None)),
        patch(f"{BASE}.get_user_currency", AsyncMock(return_value="SGD")),
        patch(f"{BASE}.toggle_currency", AsyncMock(return_value="MYR")),
        patch(f"{BASE}.create_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.soft_delete_expense", AsyncMock(return_value=False)),
        patch(f"{BASE}.update_expense", AsyncMock(return_value=None)),
    ):
        reply = await handle_update("/edit uuid=deadbeef", USER_ID, USER_UUID)
    assert "not found" in reply.lower() or "❌" in reply


# ── Edit — update mode ────────────────────────────────────────────────────────

async def test_edit_update_single_field():
    reply = await parse("/edit uuid=a3f7c2b1 amount=3.50")
    assert "✅" in reply or "Updated" in reply
    assert "3.50" in reply


async def test_edit_update_multiple_fields():
    reply = await parse("/edit uuid=a3f7c2b1 category=transport amount=3.50")
    assert "transport" in reply.lower()
    assert "3.50" in reply


async def test_edit_update_desc_with_spaces():
    """desc= must capture the full value including spaces."""
    from app.services.telegram_parser import handle_update
    captured = {}

    async def mock_update(user_id, short_id, data):
        captured["data"] = data
        exp = make_expense(description="chicken rice")
        return exp

    with (
        patch(f"{BASE}.update_expense", mock_update),
        patch(f"{BASE}.get_user_currency", AsyncMock(return_value="SGD")),
        patch(f"{BASE}.toggle_currency", AsyncMock(return_value="MYR")),
        patch(f"{BASE}.create_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.get_by_short_id", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.soft_delete_expense", AsyncMock(return_value=True)),
    ):
        await handle_update("/edit uuid=a3f7c2b1 desc=chicken rice", USER_ID, USER_UUID)

    assert captured["data"].description == "chicken rice"


async def test_edit_update_invalid_amount():
    reply = await parse("/edit uuid=a3f7c2b1 amount=notanumber")
    assert "invalid" in reply.lower() or "❌" in reply


async def test_edit_update_invalid_currency():
    reply = await parse("/edit uuid=a3f7c2b1 currency=USD")
    assert "SGD" in reply or "MYR" in reply  # error message lists valid options


# ── Help / fallback ────────────────────────────────────────────────────────────

async def test_start_returns_help():
    reply = await parse("/start")
    assert "/food" in reply
    assert "/change_currency" in reply


async def test_help_returns_help():
    reply = await parse("/help")
    assert "/food" in reply


async def test_empty_text_returns_help():
    reply = await parse("")
    assert "/food" in reply


async def test_garbage_text_returns_help():
    reply = await parse("i spent 5 dollars today")
    assert "/food" in reply


async def test_unknown_command_returns_help():
    reply = await parse("/unknowncmd")
    assert "/food" in reply


# ── Reserved command names must NOT log as expenses ───────────────────────────

async def test_reserved_change_currency_not_logged_as_expense():
    # "/change_currency 5.90" should toggle currency, not log an expense
    reply = await parse("/change_currency 5.90")
    # Should be a currency-toggle reply, NOT an expense confirmation
    assert "Logged" not in reply


async def test_reserved_remove_not_logged_as_expense():
    reply = await parse("/remove 5.90 something")
    assert "Logged" not in reply


async def test_reserved_edit_not_logged_as_expense():
    reply = await parse("/edit 5.90 something")
    assert "Logged" not in reply


# ── Regex edge cases ───────────────────────────────────────────────────────────

async def test_amount_zero_not_matched():
    # Amount 0 — regex allows it but the expense should still go through
    # (validation is on the API side; parser accepts it)
    reply = await parse("/food 0 test")
    # Parser doesn't validate amount > 0, just passes it to create_expense
    assert "FOOD" in reply


async def test_amount_three_decimals_not_matched():
    # Regex only allows up to 2 decimal places
    reply = await parse("/food 5.999 test")
    assert "Logged" not in reply  # regex won't match, falls to help


async def test_category_with_underscore():
    reply = await parse("/grab_food 8.50 nasi lemak")
    assert "GRAB_FOOD" in reply


# ── Categories ────────────────────────────────────────────────────────────────

async def test_categories_lists_all():
    reply = await parse("/categories")
    assert "food" in reply.lower()
    assert "grocery" in reply.lower()
    assert "📂" in reply or "Categories" in reply


async def test_categories_empty_list():
    from app.services.telegram_parser import handle_update
    with (
        patch(f"{BASE}.list_categories", AsyncMock(return_value=[])),
        patch(f"{BASE}.get_user_currency", AsyncMock(return_value="SGD")),
        patch(f"{BASE}.toggle_currency", AsyncMock(return_value="MYR")),
        patch(f"{BASE}.create_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.get_by_short_id", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.soft_delete_expense", AsyncMock(return_value=True)),
        patch(f"{BASE}.update_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.create_category", AsyncMock(return_value=make_category())),
        patch(f"{BASE}.delete_category", AsyncMock(return_value=True)),
    ):
        reply = await handle_update("/categories", USER_ID, USER_UUID)
    assert "no categories" in reply.lower()


async def test_addcategory_success():
    reply = await parse("/addcategory drinks")
    assert "✅" in reply
    assert "drinks" in reply.lower()


async def test_addcategory_duplicate():
    from app.services.telegram_parser import handle_update
    from app.services.category_service import CategoryExistsError
    with (
        patch(f"{BASE}.create_category", AsyncMock(side_effect=CategoryExistsError("Category 'food' already exists"))),
        patch(f"{BASE}.get_user_currency", AsyncMock(return_value="SGD")),
        patch(f"{BASE}.toggle_currency", AsyncMock(return_value="MYR")),
        patch(f"{BASE}.create_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.get_by_short_id", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.soft_delete_expense", AsyncMock(return_value=True)),
        patch(f"{BASE}.update_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.list_categories", AsyncMock(return_value=[])),
        patch(f"{BASE}.delete_category", AsyncMock(return_value=True)),
    ):
        reply = await handle_update("/addcategory food", USER_ID, USER_UUID)
    assert "❌" in reply
    assert "already exists" in reply.lower()


async def test_addcategory_missing_name():
    reply = await parse("/addcategory")
    assert "usage" in reply.lower()


async def test_delcategory_success():
    reply = await parse("/delcategory drinks")
    assert "✅" in reply
    assert "drinks" in reply.lower()


async def test_delcategory_not_found():
    from app.services.telegram_parser import handle_update
    with (
        patch(f"{BASE}.delete_category", AsyncMock(return_value=False)),
        patch(f"{BASE}.get_user_currency", AsyncMock(return_value="SGD")),
        patch(f"{BASE}.toggle_currency", AsyncMock(return_value="MYR")),
        patch(f"{BASE}.create_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.get_by_short_id", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.soft_delete_expense", AsyncMock(return_value=True)),
        patch(f"{BASE}.update_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.list_categories", AsyncMock(return_value=[])),
        patch(f"{BASE}.create_category", AsyncMock(return_value=make_category())),
    ):
        reply = await handle_update("/delcategory bogus", USER_ID, USER_UUID)
    assert "❌" in reply
    assert "not found" in reply.lower() or "no category" in reply.lower()


async def test_delcategory_missing_name():
    reply = await parse("/delcategory")
    assert "usage" in reply.lower()


# ── Unknown category rejection ────────────────────────────────────────────────

async def test_unknown_category_rejected_on_log():
    """/fod 5.90 should be rejected by create_expense's UnknownCategoryError, not create an entry."""
    from app.services.telegram_parser import handle_update
    mock_create = AsyncMock(side_effect=UnknownCategoryError("Unknown category 'fod'"))
    with (
        patch(f"{BASE}.create_expense", mock_create),
        patch(f"{BASE}.get_user_currency", AsyncMock(return_value="SGD")),
        patch(f"{BASE}.toggle_currency", AsyncMock(return_value="MYR")),
        patch(f"{BASE}.get_by_short_id", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.soft_delete_expense", AsyncMock(return_value=True)),
        patch(f"{BASE}.update_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.list_categories", AsyncMock(return_value=[])),
        patch(f"{BASE}.create_category", AsyncMock(return_value=make_category())),
        patch(f"{BASE}.delete_category", AsyncMock(return_value=True)),
    ):
        reply = await handle_update("/fod 5.90", USER_ID, USER_UUID)

    assert "❌" in reply
    assert "unknown category" in reply.lower()
    assert "/categories" in reply
    mock_create.assert_awaited_once()


async def test_unknown_category_rejected_on_edit():
    """/edit ... category=fod should be rejected by update_expense's UnknownCategoryError."""
    from app.services.telegram_parser import handle_update
    mock_update = AsyncMock(side_effect=UnknownCategoryError("Unknown category 'fod'"))
    with (
        patch(f"{BASE}.update_expense", mock_update),
        patch(f"{BASE}.get_user_currency", AsyncMock(return_value="SGD")),
        patch(f"{BASE}.toggle_currency", AsyncMock(return_value="MYR")),
        patch(f"{BASE}.create_expense", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.get_by_short_id", AsyncMock(return_value=make_expense())),
        patch(f"{BASE}.soft_delete_expense", AsyncMock(return_value=True)),
        patch(f"{BASE}.list_categories", AsyncMock(return_value=[])),
        patch(f"{BASE}.create_category", AsyncMock(return_value=make_category())),
        patch(f"{BASE}.delete_category", AsyncMock(return_value=True)),
    ):
        reply = await handle_update("/edit uuid=a3f7c2b1 category=fod", USER_ID, USER_UUID)

    assert "❌" in reply
    assert "unknown category" in reply.lower()
    assert "/categories" in reply
