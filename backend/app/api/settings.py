from fastapi import APIRouter, Depends

from app.api.expenses import get_current_user, per_request_supabase
from app.services.telegram_parser import get_user_currency, toggle_currency

router = APIRouter()


@router.get("/settings/currency")
async def get_currency(user: dict = Depends(get_current_user), _c=Depends(per_request_supabase)):
    currency = await get_user_currency(user["user_id"])
    return {"currency": currency}


@router.patch("/settings/currency")
async def patch_currency(user: dict = Depends(get_current_user), _c=Depends(per_request_supabase)):
    new_currency = await toggle_currency(user["user_id"])
    return {"currency": new_currency}
