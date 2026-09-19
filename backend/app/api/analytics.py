from typing import Literal

from fastapi import APIRouter, Depends

from app.api.expenses import get_current_user, per_request_supabase
from app.models.analytics import InvestmentOptionsResponse, SpendSummaryResponse
from app.services.analytics_service import get_investment_options, get_spend_summary

router = APIRouter()


@router.get("/analytics/spend-summary", response_model=SpendSummaryResponse)
async def spend_summary(
    currency: Literal["SGD", "MYR"],
    user: dict = Depends(get_current_user),
    _c=Depends(per_request_supabase),
):
    return await get_spend_summary(user["user_id"], currency)


@router.get("/analytics/investment-options", response_model=InvestmentOptionsResponse)
async def investment_options(
    user: dict = Depends(get_current_user),
    _c=Depends(per_request_supabase),
):
    return get_investment_options()
