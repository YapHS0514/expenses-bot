from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.api.expenses import get_current_user, per_request_supabase
from app.models.category import (
    CategoryCreate,
    CategoryListResponse,
    CategoryRename,
    CategoryResponse,
)
from app.services.category_service import (
    CategoryExistsError,
    create_category,
    delete_category,
    list_categories,
    rename_category,
)

router = APIRouter()


@router.get("/categories", response_model=CategoryListResponse)
async def get_categories(user: dict = Depends(get_current_user), _c=Depends(per_request_supabase)):
    items = await list_categories(user["user_id"])
    return CategoryListResponse(items=items)


@router.post("/categories", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
async def post_category(data: CategoryCreate, user: dict = Depends(get_current_user), _c=Depends(per_request_supabase)):
    try:
        return await create_category(user["user_id"], data.name)
    except CategoryExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.patch("/categories/{name}", response_model=CategoryResponse)
async def rename_category_route(
    name: str,
    data: CategoryRename,
    user: dict = Depends(get_current_user),
    _c=Depends(per_request_supabase),
):
    try:
        row = await rename_category(user["user_id"], name, data.new_name)
    except CategoryExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    if row is None:
        raise HTTPException(status_code=404, detail=f"Category '{name}' not found")
    return row


@router.delete("/categories/{name}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category_route(name: str, user: dict = Depends(get_current_user), _c=Depends(per_request_supabase)):
    deleted = await delete_category(user["user_id"], name)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Category '{name}' not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
