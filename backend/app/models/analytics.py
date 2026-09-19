from decimal import Decimal

from pydantic import BaseModel, field_serializer


class SpendSummaryResponse(BaseModel):
    """Average monthly spend for one currency over a trailing window.

    `avg_monthly_spend` / `total_spent` are serialized to float like
    ExpenseResponse.amount — the client formats and does arithmetic on them as
    plain JSON numbers, never as strings.
    """

    currency: str
    avg_monthly_spend: Decimal
    total_spent: Decimal
    months_observed: int
    window_months: int

    @field_serializer("avg_monthly_spend", "total_spent")
    def serialize_money(self, v: Decimal) -> float:
        return float(v)


class InvestmentOption(BaseModel):
    symbol: str
    name: str
    # Assumed long-run nominal annual return (e.g. 0.10 = 10%/yr). A rounded
    # historical figure, NOT a forecast — see the response disclaimer.
    assumed_annual_return: float
    blurb: str


class InvestmentOptionsResponse(BaseModel):
    options: list[InvestmentOption]
    disclaimer: str
