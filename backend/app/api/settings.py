from fastapi import APIRouter

from app.services.telegram_parser import get_user_currency, toggle_currency

router = APIRouter()


@router.get("/settings/currency/{telegram_user_id}")
async def get_currency(telegram_user_id: int):
    currency = await get_user_currency(telegram_user_id)
    return {"currency": currency}


@router.patch("/settings/currency/{telegram_user_id}")
async def patch_currency(telegram_user_id: int):
    new_currency = await toggle_currency(telegram_user_id)
    return {"currency": new_currency}
