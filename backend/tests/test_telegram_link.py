"""Unit tests for telegram_link service.

All Supabase calls mocked. Focus is on the state-machine and error
paths of consume_code, plus generate_code retry-on-collision.
"""
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from app.services import telegram_link
from app.services.telegram_link import LinkResult

USER_UUID = "00000000-0000-0000-0000-000000000001"
TG_USER_ID = 1234567890


def _table_mock(lookup_data=None, insert_side_effect=None):
    """Return a fake supabase client where .table('x').select(...)/.insert(...) etc.
    all chain to the terminal .execute() returning the shape we want.
    """
    lookup_exec = MagicMock(return_value=SimpleNamespace(data=lookup_data or []))
    insert_exec = MagicMock(side_effect=insert_side_effect) if insert_side_effect else MagicMock(return_value=SimpleNamespace(data=[{}]))
    delete_exec = MagicMock(return_value=SimpleNamespace(data=[{}]))

    def make_select():
        chain = MagicMock()
        chain.select.return_value = chain
        chain.eq.return_value = chain
        chain.limit.return_value = chain
        chain.execute = lookup_exec
        chain.insert.return_value = SimpleNamespace(execute=insert_exec)
        chain.delete.return_value = SimpleNamespace(
            eq=MagicMock(return_value=SimpleNamespace(execute=delete_exec)),
        )
        return chain

    client = MagicMock()
    client.table = MagicMock(side_effect=lambda name: make_select())
    return client


# ── generate_code ──────────────────────────────────────────────────────────────

async def test_generate_code_returns_code_and_expiry():
    client = _table_mock()
    with patch(f"app.services.telegram_link.get_supabase", return_value=client):
        code, expires_at = await telegram_link.generate_code(USER_UUID)
    assert len(code) == telegram_link.CODE_LEN
    assert all(c in telegram_link.CODE_ALPHABET for c in code)
    assert expires_at > datetime.now(timezone.utc)
    assert expires_at <= datetime.now(timezone.utc) + timedelta(minutes=telegram_link.TTL_MINUTES + 1)


async def test_generate_code_retries_on_collision():
    calls = {"n": 0}

    def flaky_insert(*a, **kw):
        calls["n"] += 1
        if calls["n"] == 1:
            raise Exception("duplicate key value violates unique constraint")
        return SimpleNamespace(data=[{}])

    client = _table_mock(insert_side_effect=flaky_insert)
    with patch(f"app.services.telegram_link.get_supabase", return_value=client):
        code, _ = await telegram_link.generate_code(USER_UUID)
    assert calls["n"] == 2
    assert len(code) == telegram_link.CODE_LEN


# ── consume_code ──────────────────────────────────────────────────────────────

async def test_consume_code_invalid():
    client = _table_mock(lookup_data=[])
    with patch(f"app.services.telegram_link.get_supabase", return_value=client):
        result = await telegram_link.consume_code("BOGUS12X", TG_USER_ID)
    assert result == LinkResult.CODE_INVALID


async def test_consume_code_expired():
    past = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()
    client = _table_mock(lookup_data=[{"user_id": USER_UUID, "expires_at": past}])
    with patch(f"app.services.telegram_link.get_supabase", return_value=client):
        result = await telegram_link.consume_code("EXPIRED1", TG_USER_ID)
    assert result == LinkResult.CODE_EXPIRED


async def test_consume_code_already_linked():
    future = (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat()

    def duplicate_insert(*a, **kw):
        raise Exception("duplicate key value violates unique constraint on telegram_user_id")

    client = _table_mock(
        lookup_data=[{"user_id": USER_UUID, "expires_at": future}],
        insert_side_effect=duplicate_insert,
    )
    with patch(f"app.services.telegram_link.get_supabase", return_value=client):
        result = await telegram_link.consume_code("GOODCODE", TG_USER_ID)
    assert result == LinkResult.ALREADY_LINKED


async def test_consume_code_happy_path():
    future = (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat()
    client = _table_mock(lookup_data=[{"user_id": USER_UUID, "expires_at": future}])
    with patch(f"app.services.telegram_link.get_supabase", return_value=client):
        result = await telegram_link.consume_code("GOODCODE", TG_USER_ID)
    assert result == LinkResult.LINKED


# ── get_link_status / unlink ──────────────────────────────────────────────────

async def test_get_link_status_linked():
    client = _table_mock(lookup_data=[{"telegram_user_id": TG_USER_ID}])
    with patch(f"app.services.telegram_link.get_supabase", return_value=client):
        result = await telegram_link.get_link_status(USER_UUID)
    assert result == {"linked": True, "telegram_user_id": TG_USER_ID}


async def test_get_link_status_unlinked():
    client = _table_mock(lookup_data=[])
    with patch(f"app.services.telegram_link.get_supabase", return_value=client):
        result = await telegram_link.get_link_status(USER_UUID)
    assert result == {"linked": False, "telegram_user_id": None}


async def test_unlink_returns_true_on_delete():
    client = _table_mock()
    with patch(f"app.services.telegram_link.get_supabase", return_value=client):
        result = await telegram_link.unlink(USER_UUID)
    assert result is True
