from datetime import datetime

from pydantic import BaseModel


class CategoryCreate(BaseModel):
    name: str


class CategoryRename(BaseModel):
    new_name: str


class CategoryResponse(BaseModel):
    id: str
    name: str
    created_at: datetime


class CategoryListResponse(BaseModel):
    items: list[CategoryResponse]
