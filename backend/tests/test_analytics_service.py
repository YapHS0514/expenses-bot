"""Unit tests for app.services.analytics_service.

Supabase mocked via patching get_supabase — no live connection. The mock is a
chainable builder: the query filters (eq/is_/gte/select) are no-ops for the
test since we control exactly what .execute() returns; correctness lives in the
Python-side monthly bucketing and averaging.
"""
from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import MagicMock, patch

from app.services import analytics_service

BASE = "app.services.analytics_service"
USER_ID = "00000000-0000-0000-0000-000000000001"


def _make_client(rows):
    client = MagicMock()
    table = client.table.return_value
    for method in ("select", "eq", "is_", "gte", "lt", "order", "range", "limit"):
        getattr(table, method).return_value = table
    table.execute.return_value = MagicMock(data=rows)
    return client


def _row(amount, created_at, currency="SGD"):
    return {"amount": str(amount), "created_at": created_at, "currency": currency}


async def _summary(rows, currency="SGD"):
    client = _make_client(rows)
    with patch(f"{BASE}.get_supabase", return_value=client):
        return await analytics_service.get_spend_summary(USER_ID, currency)


# ── get_spend_summary ───────────────────────────────────────────────────────

async def test_avg_over_multiple_months():
    rows = [
        _row("100.00", "2026-07-05T10:00:00Z"),
        _row("50.00", "2026-07-20T10:00:00Z"),   # July total 150
        _row("300.00", "2026-08-10T10:00:00Z"),  # Aug total 300
        _row("50.00", "2026-09-01T10:00:00Z"),   # Sep total 50
    ]
    result = await _summary(rows)
    assert result.total_spent == Decimal("500.00")
    assert result.months_observed == 3
    assert result.avg_monthly_spend == Decimal("500.00") / 3
    assert result.window_months == 12


async def test_single_month():
    rows = [
        _row("12.34", "2026-09-02T08:00:00Z"),
        _row("7.66", "2026-09-15T08:00:00Z"),
    ]
    result = await _summary(rows)
    assert result.months_observed == 1
    assert result.avg_monthly_spend == Decimal("20.00")
    assert result.total_spent == Decimal("20.00")


async def test_empty_yields_zero_average():
    result = await _summary([])
    assert result.months_observed == 0
    assert result.avg_monthly_spend == Decimal("0")
    assert result.total_spent == Decimal("0")


async def test_currency_passed_to_query():
    """The currency filter is applied server-side; confirm the service threads
    the requested currency through to .eq and echoes it in the response."""
    client = _make_client([_row("10.00", "2026-09-01T00:00:00Z", currency="MYR")])
    with patch(f"{BASE}.get_supabase", return_value=client):
        result = await analytics_service.get_spend_summary(USER_ID, "MYR")
    client.table.return_value.eq.assert_any_call("currency", "MYR")
    assert result.currency == "MYR"


async def test_soft_delete_filter_applied():
    client = _make_client([])
    with patch(f"{BASE}.get_supabase", return_value=client):
        await analytics_service.get_spend_summary(USER_ID, "SGD")
    client.table.return_value.is_.assert_any_call("deleted_at", "null")


async def test_serialization_to_float():
    rows = [_row("100.00", "2026-07-05T10:00:00Z")]
    result = await _summary(rows)
    dumped = result.model_dump()
    assert isinstance(dumped["avg_monthly_spend"], float)
    assert dumped["avg_monthly_spend"] == 100.0


# ── get_investment_options ──────────────────────────────────────────────────

def test_investment_options_returns_constant_with_disclaimer():
    result = analytics_service.get_investment_options()
    assert len(result.options) >= 3
    symbols = {o.symbol for o in result.options}
    assert "VOO" in symbols
    assert result.disclaimer
    assert "not financial advice" in result.disclaimer.lower()
    for opt in result.options:
        assert 0 < opt.assumed_annual_return < 1
