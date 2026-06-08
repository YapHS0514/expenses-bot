from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.api.expenses import get_current_user
from app.models.category import CategoryCreate, CategoryListResponse, CategoryResponse
from app.services.category_service import (
    CategoryExistsError,
    create_category,
    delete_category,
    list_categories,
)

router = APIRouter()


@router.get("/categories", response_model=CategoryListResponse)
async def get_categories(_user: dict = Depends(get_current_user)):
    items = await list_categories()
    return CategoryListResponse(items=items)


@router.post("/categories", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
async def post_category(data: CategoryCreate, _user: dict = Depends(get_current_user)):
    try:
        return await create_category(data.name)
    except CategoryExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.delete("/categories/{name}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category_route(name: str, _user: dict = Depends(get_current_user)):
    deleted = await delete_category(name)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Category '{name}' not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
