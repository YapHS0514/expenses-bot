from datetime import datetime
from decimal import Decimal
from typing import Literal, Optional
from pydantic import BaseModel


class ExpenseCreate(BaseModel):
    category: str
    amount: Decimal
    currency: Literal["SGD", "MYR"]
    description: Optional[str] = None
    source: Literal["telegram", "web"] = "web"
    telegram_user_id: Optional[int] = None


class ExpenseUpdate(BaseModel):
    category: Optional[str] = None
    amount: Optional[Decimal] = None
    currency: Optional[Literal["SGD", "MYR"]] = None
    description: Optional[str] = None


class ExpenseResponse(BaseModel):
    id: str
    category: str
    amount: Decimal
    currency: str
    description: Optional[str] = None
    source: str
    telegram_user_id: Optional[int] = None
    created_at: datetime
    updated_at: datetime


class ExpenseListResponse(BaseModel):
    items: list[ExpenseResponse]
    total: int
