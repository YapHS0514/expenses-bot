"""
Unit tests for telegram_parser.handle_update().

All Supabase/DB calls are mocked — tests run without any live connection.
"""
from decimal import Decimal
from unittest.mock import AsyncMock, patch

import pytest

from app.services.category_service import UnknownCategoryError
from app.services.pending_actions import PendingActionRow
from tests.conftest import make_category, make_expense

# ── Helpers ───────────────────────────────────────────────────────────────────

BASE = "app.services.telegram_parser"
PENDING = "app.services.pending_actions"
USER_ID = 99999
USER_UUID = "00000000-0000-0000-0000-000000000001"


async def parse(text: str, uid: int = USER_ID, currency: str = "SGD") -> str:
    """Run handle_update with DB mocked out. Returns the reply string.

    Default mocks assume the happy path: a single expense matches short-UUID
    lookups, updates and deletes succeed, no pending action is stored.
    """
    from app.services.telegram_parser import handle_update

    default_expense = make_expense()
    with (
        patch(f"{BASE}.get_user_currency", AsyncMock(return_value=currency)),
        patch(f"{BASE}.toggle_currency", AsyncMock(return_value="MYR" if currency == "SGD" else "SGD")),
        patch(f"{BASE}.create_expense", AsyncMock(return_value=default_expense)),
        patch(f"{BASE}.find_candidates_by_short_id", AsyncMock(return_value=[default_expense])),
        patch(f"{BASE}.get_by_id", AsyncMock(return_value=default_expense)),
        patch(f"{BASE}.soft_delete_by_id", AsyncMock(return_value=True)),
        patch(f"{BASE}.update_expense", AsyncMock(return_value=make_expense(
            category="transport", amount=Decimal("3.50"), description="bus"
        ))),
        patch(f"{BASE}.list_categories", AsyncMock(return_value=[
            make_category(name="food"), make_category(name="grocery"),
        ])),
        patch(f"{BASE}.create_category", AsyncMock(return_value=make_category(name="drinks"))),
        patch(f"{BASE}.delete_category", AsyncMock(return_value=True)),
        patch(f"{BASE}.pending_actions.upsert_pending", AsyncMock(return_value=None)),
        patch(f"{BASE}.pending_actions.get_pending", AsyncMock(return_value=None)),
        patch(f"{BASE}.pending_actions.clear_pending", AsyncMock(return_value=None)),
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

async def test_remove_single_match_shows_full_entry():
    """Success reply must include category + amount + description so the user
    can visually confirm the right entry was deleted."""
    reply = await parse("/remove uuid=a3f7c2b1")
    assert "✅" in reply
    assert "Deleted" in reply
    assert "food" in reply.lower()
    assert "5.90" in reply
    assert "caifan" in reply
    assert "a3f7c2b1" in reply


async def test_remove_not_found():
    from app.services.telegram_parser import handle_update
    with _mock_deps(find_candidates=[]):
        reply = await handle_update("/remove uuid=deadbeef", USER_ID, USER_UUID)
    assert "not found" in reply.lower() or "❌" in reply


async def test_remove_missing_uuid():
    reply = await parse("/remove")
    assert "usage" in reply.lower() or "uuid" in reply.lower()


async def test_remove_multi_match_disambiguates_and_stores_pending():
    """Two prefix collisions → numbered list + pending action UPSERT, no delete yet."""
    from app.services.telegram_parser import handle_update

    exp1 = make_expense(id="a3f7c2b1-1111-1111-1111-111111111111", description="bun")
    exp2 = make_expense(id="a3f7c2b1-2222-2222-2222-222222222222",
                        amount=Decimal("7.80"), description="buns")
    upsert = AsyncMock(return_value=None)
    delete = AsyncMock(return_value=True)
    with _mock_deps(find_candidates=[exp1, exp2], upsert_pending=upsert, soft_delete_by_id=delete):
        reply = await handle_update("/remove uuid=a3f7c2b1", USER_ID, USER_UUID)

    assert "1." in reply and "2." in reply
    assert "bun" in reply and "buns" in reply
    assert "/choose" in reply
    delete.assert_not_awaited()  # no destructive action until /choose
    upsert.assert_awaited_once()
    kwargs = upsert.await_args.kwargs
    assert kwargs["action"] == "remove"
    assert kwargs["candidate_ids"] == [exp1.id, exp2.id]


# ── Edit — view mode ──────────────────────────────────────────────────────────

async def test_edit_view_single_match():
    reply = await parse("/edit uuid=a3f7c2b1")
    assert "food" in reply.lower()
    assert "5.90" in reply
    assert "caifan" in reply
    # Should show inline edit instruction
    assert "/edit uuid=" in reply


async def test_edit_view_not_found():
    from app.services.telegram_parser import handle_update
    with _mock_deps(find_candidates=[]):
        reply = await handle_update("/edit uuid=deadbeef", USER_ID, USER_UUID)
    assert "not found" in reply.lower() or "❌" in reply


async def test_edit_view_multi_match_stores_pending():
    from app.services.telegram_parser import handle_update

    exp1 = make_expense(id="a3f7c2b1-1111-1111-1111-111111111111")
    exp2 = make_expense(id="a3f7c2b1-2222-2222-2222-222222222222", amount=Decimal("7.80"))
    upsert = AsyncMock(return_value=None)
    with _mock_deps(find_candidates=[exp1, exp2], upsert_pending=upsert):
        reply = await handle_update("/edit uuid=a3f7c2b1", USER_ID, USER_UUID)

    assert "1." in reply and "2." in reply
    assert "/choose" in reply
    upsert.assert_awaited_once()
    assert upsert.await_args.kwargs["action"] == "edit_view"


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
        return make_expense(description="chicken rice")

    with _mock_deps(update_expense=mock_update):
        await handle_update("/edit uuid=a3f7c2b1 desc=chicken rice", USER_ID, USER_UUID)

    assert captured["data"].description == "chicken rice"


async def test_edit_update_invalid_amount():
    reply = await parse("/edit uuid=a3f7c2b1 amount=notanumber")
    assert "invalid" in reply.lower() or "❌" in reply


async def test_edit_update_invalid_currency():
    reply = await parse("/edit uuid=a3f7c2b1 currency=USD")
    assert "SGD" in reply or "MYR" in reply  # error message lists valid options


async def test_edit_update_multi_match_stores_pending_with_payload():
    from app.services.telegram_parser import handle_update

    exp1 = make_expense(id="a3f7c2b1-1111-1111-1111-111111111111")
    exp2 = make_expense(id="a3f7c2b1-2222-2222-2222-222222222222")
    upsert = AsyncMock(return_value=None)
    update = AsyncMock(return_value=make_expense())
    with _mock_deps(find_candidates=[exp1, exp2], upsert_pending=upsert, update_expense=update):
        reply = await handle_update(
            "/edit uuid=a3f7c2b1 amount=9.99 desc=updated", USER_ID, USER_UUID
        )

    assert "/choose" in reply
    update.assert_not_awaited()  # no update until /choose
    upsert.assert_awaited_once()
    kwargs = upsert.await_args.kwargs
    assert kwargs["action"] == "edit_update"
    assert kwargs["edit_payload"]["amount"] == "9.99"  # Decimal serialized as string
    assert kwargs["edit_payload"]["description"] == "updated"


# ── /choose ───────────────────────────────────────────────────────────────────

async def test_choose_no_pending():
    reply = await parse("/choose 1")
    assert "nothing pending" in reply.lower() or "❌" in reply


async def test_choose_out_of_range():
    from app.services.telegram_parser import handle_update
    pending = PendingActionRow(
        action="remove",
        candidate_ids=["a3f7c2b1-1111-1111-1111-111111111111"],
        edit_payload=None,
        created_at=None,
    )
    with _mock_deps(get_pending=pending):
        reply = await handle_update("/choose 5", USER_ID, USER_UUID)
    assert "invalid" in reply.lower() or "❌" in reply


async def test_choose_completes_remove():
    from app.services.telegram_parser import handle_update

    target = make_expense(id="a3f7c2b1-2222-2222-2222-222222222222",
                          description="picked one")
    pending = PendingActionRow(
        action="remove",
        candidate_ids=["a3f7c2b1-1111-1111-1111-111111111111", target.id],
        edit_payload=None,
        created_at=None,
    )
    delete = AsyncMock(return_value=True)
    get_by_id = AsyncMock(return_value=target)
    clear = AsyncMock(return_value=None)
    with _mock_deps(get_pending=pending, soft_delete_by_id=delete,
                    get_by_id=get_by_id, clear_pending=clear):
        reply = await handle_update("/choose 2", USER_ID, USER_UUID)

    assert "✅" in reply
    assert "Deleted" in reply
    assert "picked one" in reply
    delete.assert_awaited_once_with(USER_UUID, target.id)
    clear.assert_awaited_once()


async def test_choose_completes_edit_update():
    from app.services.telegram_parser import handle_update

    target_id = "a3f7c2b1-1111-1111-1111-111111111111"
    updated = make_expense(id=target_id, amount=Decimal("9.99"), description="updated")
    pending = PendingActionRow(
        action="edit_update",
        candidate_ids=[target_id],
        edit_payload={"amount": "9.99", "description": "updated"},
        created_at=None,
    )
    captured = {}

    async def mock_update(user_id, short_id, data):
        captured["short_id"] = short_id
        captured["data"] = data
        return updated

    clear = AsyncMock(return_value=None)
    with _mock_deps(get_pending=pending, update_expense=mock_update, clear_pending=clear):
        reply = await handle_update("/choose 1", USER_ID, USER_UUID)

    assert "✅" in reply
    assert "9.99" in reply
    assert captured["short_id"] == target_id
    assert captured["data"].amount == Decimal("9.99")
    assert captured["data"].description == "updated"
    clear.assert_awaited_once()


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
    reply = await parse("/change_currency 5.90")
    assert "Logged" not in reply


async def test_reserved_remove_not_logged_as_expense():
    reply = await parse("/remove 5.90 something")
    assert "Logged" not in reply


async def test_reserved_edit_not_logged_as_expense():
    reply = await parse("/edit 5.90 something")
    assert "Logged" not in reply


async def test_reserved_choose_not_logged_as_expense():
    reply = await parse("/choose 5.90 something")
    assert "Logged" not in reply


# ── Regex edge cases ───────────────────────────────────────────────────────────

async def test_amount_zero_not_matched():
    reply = await parse("/food 0 test")
    assert "FOOD" in reply


async def test_amount_three_decimals_not_matched():
    reply = await parse("/food 5.999 test")
    assert "Logged" not in reply


async def test_amount_with_letter_returns_targeted_error():
    """/food 16.9o should call out the invalid amount, not dump HELP_TEXT."""
    reply = await parse("/food 16.9o cheesecake")
    assert "invalid amount" in reply.lower()
    assert "16.9o" in reply
    assert "/food" not in reply  # not the help fallback


async def test_amount_missing_returns_targeted_error():
    reply = await parse("/food notanumber")
    assert "invalid amount" in reply.lower()


async def test_reserved_word_bad_amount_falls_back_to_help():
    """A reserved command shape shouldn't trip the invalid-amount fallback."""
    reply = await parse("/remove notauuid")
    # Not the invalid-amount message — /remove has its own usage hint.
    assert "invalid amount" not in reply.lower()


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
    with _mock_deps(list_categories=[]):
        reply = await handle_update("/categories", USER_ID, USER_UUID)
    assert "no categories" in reply.lower()


async def test_addcategory_success():
    reply = await parse("/addcategory drinks")
    assert "✅" in reply
    assert "drinks" in reply.lower()


async def test_addcategory_duplicate():
    from app.services.telegram_parser import handle_update
    from app.services.category_service import CategoryExistsError
    with _mock_deps(create_category_error=CategoryExistsError("Category 'food' already exists")):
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
    with _mock_deps(delete_category=False):
        reply = await handle_update("/delcategory bogus", USER_ID, USER_UUID)
    assert "❌" in reply
    assert "not found" in reply.lower() or "no category" in reply.lower()


async def test_delcategory_missing_name():
    reply = await parse("/delcategory")
    assert "usage" in reply.lower()


# ── Unknown category rejection ────────────────────────────────────────────────

async def test_unknown_category_rejected_on_log():
    from app.services.telegram_parser import handle_update
    mock_create = AsyncMock(side_effect=UnknownCategoryError("Unknown category 'fod'"))
    with _mock_deps(create_expense=mock_create):
        reply = await handle_update("/fod 5.90", USER_ID, USER_UUID)

    assert "❌" in reply
    assert "unknown category" in reply.lower()
    assert "/categories" in reply
    mock_create.assert_awaited_once()


async def test_unknown_category_rejected_on_edit():
    from app.services.telegram_parser import handle_update
    mock_update = AsyncMock(side_effect=UnknownCategoryError("Unknown category 'fod'"))
    with _mock_deps(update_expense=mock_update):
        reply = await handle_update("/edit uuid=a3f7c2b1 category=fod", USER_ID, USER_UUID)

    assert "❌" in reply
    assert "unknown category" in reply.lower()
    assert "/categories" in reply


# ── Mock harness ──────────────────────────────────────────────────────────────

def _mock_deps(
    *,
    find_candidates=None,
    get_by_id=None,
    soft_delete_by_id=None,
    update_expense=None,
    create_expense=None,
    list_categories=None,
    create_category_error=None,
    delete_category=None,
    get_pending=None,
    upsert_pending=None,
    clear_pending=None,
):
    """Context manager stack of parser-level patches. Any param left None
    falls back to the happy-path default from parse().
    """
    default_expense = make_expense()
    _find = find_candidates if find_candidates is not None else [default_expense]
    _get_id = get_by_id if get_by_id is not None else default_expense
    _soft = soft_delete_by_id if soft_delete_by_id is not None else AsyncMock(return_value=True)
    _update = update_expense if update_expense is not None else AsyncMock(
        return_value=make_expense(category="transport", amount=Decimal("3.50"), description="bus")
    )
    _create = create_expense if create_expense is not None else AsyncMock(return_value=default_expense)
    _list = list_categories if list_categories is not None else [
        make_category(name="food"), make_category(name="grocery"),
    ]
    _create_cat = AsyncMock(
        side_effect=create_category_error
    ) if create_category_error is not None else AsyncMock(return_value=make_category(name="drinks"))
    _del_cat = delete_category if delete_category is not None else True
    _get_pending = get_pending
    _upsert = upsert_pending if upsert_pending is not None else AsyncMock(return_value=None)
    _clear = clear_pending if clear_pending is not None else AsyncMock(return_value=None)

    def _wrap_async(v):
        return v if callable(v) and hasattr(v, "assert_awaited_once") else AsyncMock(return_value=v)

    return _StackContext([
        patch(f"{BASE}.get_user_currency", AsyncMock(return_value="SGD")),
        patch(f"{BASE}.toggle_currency", AsyncMock(return_value="MYR")),
        patch(f"{BASE}.create_expense", _create if callable(_create) and hasattr(_create, "assert_awaited_once") else AsyncMock(return_value=_create)),
        patch(f"{BASE}.find_candidates_by_short_id", AsyncMock(return_value=_find)),
        patch(f"{BASE}.get_by_id", _get_id if callable(_get_id) and hasattr(_get_id, "assert_awaited_once") else AsyncMock(return_value=_get_id)),
        patch(f"{BASE}.soft_delete_by_id", _soft if callable(_soft) and hasattr(_soft, "assert_awaited_once") else AsyncMock(return_value=_soft)),
        patch(f"{BASE}.update_expense", _update if callable(_update) else AsyncMock(return_value=_update)),
        patch(f"{BASE}.list_categories", AsyncMock(return_value=_list)),
        patch(f"{BASE}.create_category", _create_cat),
        patch(f"{BASE}.delete_category", AsyncMock(return_value=_del_cat)),
        patch(f"{BASE}.pending_actions.upsert_pending", _upsert),
        patch(f"{BASE}.pending_actions.get_pending", AsyncMock(return_value=_get_pending)),
        patch(f"{BASE}.pending_actions.clear_pending", _clear),
    ])


class _StackContext:
    """Minimal ExitStack replacement so tests read cleaner with `with _mock_deps(...)`."""
    def __init__(self, patches):
        self._patches = patches

    def __enter__(self):
        for p in self._patches:
            p.start()
        return self

    def __exit__(self, *exc):
        for p in reversed(self._patches):
            p.stop()
        return False
