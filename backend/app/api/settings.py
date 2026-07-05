from fastapi import APIRouter, Depends, Response, status

from app.api.expenses import get_current_user, per_request_supabase
from app.services import telegram_link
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


@router.get("/settings/telegram/link-status")
async def get_telegram_link_status(
    user: dict = Depends(get_current_user),
    _c=Depends(per_request_supabase),
):
    return await telegram_link.get_link_status(user["user_id"])


@router.post("/settings/telegram/link-code")
async def post_telegram_link_code(
    user: dict = Depends(get_current_user),
    _c=Depends(per_request_supabase),
):
    code, expires_at = await telegram_link.generate_code(user["user_id"])
    return {"code": code, "expires_at": expires_at.isoformat()}


@router.delete("/settings/telegram/link", status_code=status.HTTP_204_NO_CONTENT)
async def delete_telegram_link(
    user: dict = Depends(get_current_user),
    _c=Depends(per_request_supabase),
):
    await telegram_link.unlink(user["user_id"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)
