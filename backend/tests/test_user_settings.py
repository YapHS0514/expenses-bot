"""
Unit tests for app.services.user_settings (onboarding-prefs + anomaly-threshold
functions).

Supabase mocked via patching get_supabase — no live connection.
"""
from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import MagicMock, patch

import pytest
from pydantic import ValidationError

from app.models.user_settings import AnomalyPrefsPatch
from app.services import user_settings

BASE = "app.services.user_settings"
USER_ID = "00000000-0000-0000-0000-000000000001"


def _make_client(execute_return=None, execute_side_effect=None):
    """Chainable Supabase mock. Every builder method returns self;
    .execute() returns/raises as configured."""
    client = MagicMock()
    table = client.table.return_value
    for method in ("select", "insert", "update", "upsert", "delete", "eq", "limit", "order"):
        getattr(table, method).return_value = table

    if execute_side_effect is not None:
        table.execute.side_effect = execute_side_effect
    else:
        table.execute.return_value = execute_return
    return client


def _row(tour_dismissed_at=None, onboarding_completed_at=None, terms_accepted_at=None):
    return {
        "user_id": USER_ID,
        "onboarding_completed_at": onboarding_completed_at,
        "tour_dismissed_at": tour_dismissed_at,
        "terms_accepted_at": terms_accepted_at,
    }


# ── get_onboarding_prefs ────────────────────────────────────────────────────

async def test_get_prefs_returns_row_when_present():
    response = MagicMock(data=[_row(tour_dismissed_at="2026-07-11T10:00:00Z")])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await user_settings.get_onboarding_prefs(USER_ID)

    assert result.tour_dismissed_at is not None
    assert result.tour_dismissed_at.year == 2026
    assert result.onboarding_completed_at is None
    client.table.assert_called_with("user_settings")
    client.table.return_value.eq.assert_any_call("user_id", USER_ID)


async def test_get_prefs_returns_nulls_when_no_row():
    response = MagicMock(data=[])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await user_settings.get_onboarding_prefs(USER_ID)

    assert result.tour_dismissed_at is None
    assert result.onboarding_completed_at is None


async def test_get_prefs_scopes_query_to_user_id():
    response = MagicMock(data=[])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        await user_settings.get_onboarding_prefs(USER_ID)

    client.table.return_value.eq.assert_any_call("user_id", USER_ID)


# ── patch_onboarding_prefs ──────────────────────────────────────────────────

async def test_patch_prefs_upserts_provided_field():
    now = datetime(2026, 7, 11, 12, 0, 0, tzinfo=timezone.utc)
    response = MagicMock(data=[_row(tour_dismissed_at=now.isoformat())])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await user_settings.patch_onboarding_prefs(
            USER_ID, {"tour_dismissed_at": now}
        )

    assert result.tour_dismissed_at is not None
    table = client.table.return_value
    upsert_call = table.upsert.call_args
    payload = upsert_call.args[0]
    assert payload["user_id"] == USER_ID
    assert payload["tour_dismissed_at"] == now.isoformat()
    assert "updated_at" in payload
    assert upsert_call.kwargs.get("on_conflict") == "user_id"


async def test_patch_prefs_accepts_explicit_null_to_clear():
    # Replay tour path: caller sends tour_dismissed_at=None to clear the column.
    response = MagicMock(data=[_row(tour_dismissed_at=None)])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await user_settings.patch_onboarding_prefs(
            USER_ID, {"tour_dismissed_at": None}
        )

    assert result.tour_dismissed_at is None
    table = client.table.return_value
    payload = table.upsert.call_args.args[0]
    assert payload["tour_dismissed_at"] is None


async def test_patch_prefs_ignores_unset_fields():
    # Caller sends {} — only user_id + updated_at go into the payload.
    response = MagicMock(data=[_row()])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        await user_settings.patch_onboarding_prefs(USER_ID, {})

    table = client.table.return_value
    payload = table.upsert.call_args.args[0]
    assert set(payload.keys()) == {"user_id", "updated_at"}


# ── terms_accepted_at (PR6) ────────────────────────────────────────────────

async def test_get_prefs_returns_terms_accepted_at():
    response = MagicMock(data=[_row(terms_accepted_at="2026-07-12T09:30:00Z")])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await user_settings.get_onboarding_prefs(USER_ID)

    assert result.terms_accepted_at is not None
    assert result.terms_accepted_at.year == 2026


async def test_patch_prefs_upserts_terms_accepted_at():
    now = datetime(2026, 7, 12, 12, 0, 0, tzinfo=timezone.utc)
    response = MagicMock(data=[_row(terms_accepted_at=now.isoformat())])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await user_settings.patch_onboarding_prefs(
            USER_ID, {"terms_accepted_at": now}
        )

    assert result.terms_accepted_at is not None
    table = client.table.return_value
    payload = table.upsert.call_args.args[0]
    assert payload["terms_accepted_at"] == now.isoformat()


# ── anomaly threshold (migration 009) ──────────────────────────────────────


async def test_get_anomaly_returns_stored_threshold():
    # PostgREST hands NUMERIC back as a string — must survive as exact cents.
    response = MagicMock(data=[{"anomaly_threshold": "250.50"}])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await user_settings.get_anomaly_prefs(USER_ID)

    assert result.anomaly_threshold == Decimal("250.50")
    client.table.assert_called_with("user_settings")
    client.table.return_value.eq.assert_any_call("user_id", USER_ID)


async def test_get_anomaly_falls_back_to_default_when_no_row():
    # Legacy users predating the seed trigger: no row, not an error.
    response = MagicMock(data=[])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await user_settings.get_anomaly_prefs(USER_ID)

    assert result.anomaly_threshold == user_settings.DEFAULT_ANOMALY_THRESHOLD


async def test_patch_anomaly_round_trips_exact_cents():
    response = MagicMock(data=[{"anomaly_threshold": "49.99"}])
    client = _make_client(execute_return=response)

    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await user_settings.patch_anomaly_prefs(USER_ID, Decimal("49.99"))

    assert result.anomaly_threshold == Decimal("49.99")
    upsert_call = client.table.return_value.upsert.call_args
    payload = upsert_call.args[0]
    assert payload["user_id"] == USER_ID
    # String, not float — a float round-trip would reintroduce cent drift.
    assert payload["anomaly_threshold"] == "49.99"
    assert "updated_at" in payload
    assert upsert_call.kwargs.get("on_conflict") == "user_id"


@pytest.mark.parametrize("bad", ["0", "-1", "100000000.00"])
def test_anomaly_patch_model_rejects_out_of_range(bad):
    # Bounds mirror the column: CHECK (> 0) and NUMERIC(10,2)'s ceiling.
    with pytest.raises(ValidationError):
        AnomalyPrefsPatch(anomaly_threshold=Decimal(bad))


def test_anomaly_patch_model_accepts_boundary_values():
    assert AnomalyPrefsPatch(anomaly_threshold=Decimal("0.01")).anomaly_threshold == Decimal("0.01")
    assert AnomalyPrefsPatch(
        anomaly_threshold=Decimal("99999999.99")
    ).anomaly_threshold == Decimal("99999999.99")
