"""Read-only analytics aggregations for the dashboard's Invest tab.

`get_spend_summary` computes a user's average monthly spend for a single
currency over a trailing window, so the Invest tab can derive how much surplus
they could realistically put toward investing. No FX conversion — a scan is
always scoped to one currency, mirroring every other analytic (see
migration 009's note on the no-exchange-rate design).

`get_investment_options` is the single source of truth for the curated index
list and their assumed long-run returns. These are rounded historical nominal
figures used for a forward projection — explicitly NOT financial advice, hence
the DISCLAIMER travelling with them.
"""
import asyncio
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from app.database import get_supabase
from app.models.analytics import (
    InvestmentOption,
    InvestmentOptionsResponse,
    SpendSummaryResponse,
)

DEFAULT_WINDOW_MONTHS = 12

# Curated broad-market indexes. `assumed_annual_return` is a rounded long-run
# nominal average, not a forecast — the DISCLAIMER makes that explicit to the
# user. Kept here (not in the frontend) so the finance assumptions live in one
# testable place.
INVESTMENT_OPTIONS: list[InvestmentOption] = [
    InvestmentOption(
        symbol="VOO",
        name="S&P 500",
        assumed_annual_return=0.10,
        blurb="500 largest US companies — the classic broad-market benchmark.",
    ),
    InvestmentOption(
        symbol="QQQ",
        name="Nasdaq-100",
        assumed_annual_return=0.13,
        blurb="100 largest non-financial Nasdaq firms — tech-heavy, higher swings.",
    ),
    InvestmentOption(
        symbol="VT",
        name="Total World",
        assumed_annual_return=0.08,
        blurb="Global stocks, US and international — maximally diversified.",
    ),
    InvestmentOption(
        symbol="VWRA",
        name="FTSE All-World (acc)",
        assumed_annual_return=0.08,
        blurb="Accumulating all-world ETF popular with non-US investors.",
    ),
]

DISCLAIMER = (
    "Projections use a rounded long-run historical return and are for "
    "illustration only. Past performance does not guarantee future results; "
    "this is not financial advice."
)


def _window_start_iso(window_months: int) -> str:
    """Lower bound on created_at for the trailing window, as an ISO string —
    same shape expense_service uses for its date filters. Approximated as
    30-day months, which is fine for a spend-average window.
    """
    start = datetime.now(timezone.utc) - timedelta(days=30 * window_months)
    return start.isoformat()


def _month_key(created_at: str) -> str:
    """`YYYY-MM` bucket from an ISO created_at string, same client-side
    bucketing the chart uses. UTC-based, matching how rows are stored/filtered.
    """
    dt = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
    return f"{dt.year:04d}-{dt.month:02d}"


async def get_spend_summary(
    user_id: str,
    currency: str,
    window_months: int = DEFAULT_WINDOW_MONTHS,
) -> SpendSummaryResponse:
    client = get_supabase()
    start_iso = _window_start_iso(window_months)

    def _query():
        return (
            client.table("expenses")
            .select("amount, created_at")
            .eq("user_id", user_id)
            .eq("currency", currency)
            .is_("deleted_at", "null")
            .gte("created_at", start_iso)
            .execute()
        )

    response = await asyncio.to_thread(_query)
    rows = response.data or []

    monthly: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    for row in rows:
        # Decimal(str(...)) keeps exact cents — PostgREST returns NUMERIC as a
        # string, and routing through float would reintroduce drift.
        monthly[_month_key(row["created_at"])] += Decimal(str(row["amount"]))

    total = sum(monthly.values(), Decimal("0"))
    months_observed = len(monthly)
    avg = (total / months_observed) if months_observed else Decimal("0")

    return SpendSummaryResponse(
        currency=currency,
        avg_monthly_spend=avg,
        total_spent=total,
        months_observed=months_observed,
        window_months=window_months,
    )


def get_investment_options() -> InvestmentOptionsResponse:
    return InvestmentOptionsResponse(options=INVESTMENT_OPTIONS, disclaimer=DISCLAIMER)
