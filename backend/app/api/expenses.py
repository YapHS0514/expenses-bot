import asyncio
import sys
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response, status

from app.database import get_supabase
from app.models.expense import (
    ExpenseCreate,
    ExpenseListResponse,
    ExpenseResponse,
    ExpenseUpdate,
)
from app.services.category_service import UnknownCategoryError
from app.services.expense_service import (
    create_expense,
    get_by_short_id,
    list_expenses,
    soft_delete_expense,
    update_expense,
)

router = APIRouter()


async def get_current_user(authorization: Optional[str] = Header(None)) -> dict:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header")

    token = authorization[len("bearer "):]
    client = get_supabase()
    try:
        user_response = await asyncio.to_thread(lambda: client.auth.get_user(token))
        if user_response is None or user_response.user is None:
            raise HTTPException(status_code=401, detail="Invalid or expired token")
        return {"user": user_response.user}
    except HTTPException:
        raise
    except Exception as exc:
        print(f"[auth] token validation error: {exc}", file=sys.stderr)
        raise HTTPException(status_code=401, detail="Invalid or expired token")


async def _get_or_404(short_id: str) -> ExpenseResponse:
    expense = await get_by_short_id(short_id)
    if expense is None:
        raise HTTPException(status_code=404, detail=f"Expense '{short_id}' not found")
    return expense


@router.get("/expenses", response_model=ExpenseListResponse)
async def get_expenses(
    category: Optional[str] = Query(None),
    currency: Optional[str] = Query(None),
    from_date: Optional[str] = Query(None, description="ISO date, e.g. 2024-01-01"),
    to_date: Optional[str] = Query(None, description="ISO date, e.g. 2024-12-31"),
    limit: int = Query(50, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    _user: dict = Depends(get_current_user),
):
    items, total = await list_expenses(
        category=category,
        currency=currency,
        from_date=from_date,
        to_date=to_date,
        limit=limit,
        offset=offset,
    )
    return ExpenseListResponse(items=items, total=total)


@router.post("/expenses", response_model=ExpenseResponse, status_code=status.HTTP_201_CREATED)
async def post_expense(data: ExpenseCreate, _user: dict = Depends(get_current_user)):
    try:
        return await create_expense(data)
    except UnknownCategoryError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/expenses/{id}", response_model=ExpenseResponse)
async def get_expense(id: str, _user: dict = Depends(get_current_user)):
    return await _get_or_404(id)


@router.patch("/expenses/{id}", response_model=ExpenseResponse)
async def patch_expense(id: str, data: ExpenseUpdate, _user: dict = Depends(get_current_user)):
    try:
        updated = await update_expense(short_id=id, data=data)
    except UnknownCategoryError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Expense '{id}' not found")
    return updated


@router.delete("/expenses/{id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_expense(id: str, _user: dict = Depends(get_current_user)):
    deleted = await soft_delete_expense(short_id=id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Expense '{id}' not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
