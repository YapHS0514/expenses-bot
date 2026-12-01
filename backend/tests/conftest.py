"""
Shared fixtures. All DB/Supabase calls are mocked — no live connection needed.
"""
import os
from decimal import Decimal
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch
import pytest

from app.models.category import CategoryResponse
from app.models.expense import ExpenseResponse

# ── Dummy env so config.py doesn't blow up on import ──────────────────────────
os.environ.setdefault("SUPABASE_URL", "https://test.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "test-service-key")
os.environ.setdefault("SUPABASE_ANON_KEY", "test-anon-key")
os.environ.setdefault("TELEGRAM_BOT_TOKEN", "123:test")
os.environ.setdefault("TELEGRAM_WEBHOOK_SECRET", "test-secret")


def make_expense(
    id: str = "a3f7c2b1-0000-0000-0000-000000000000",
    category: str = "food",
    amount: Decimal = Decimal("5.90"),
    currency: str = "SGD",
    description: str | None = "caifan",
    source: str = "telegram",
) -> ExpenseResponse:
    now = datetime.now(timezone.utc)
    return ExpenseResponse(
        id=id,
        category=category,
        amount=amount,
        currency=currency,
        description=description,
        source=source,
        telegram_user_id=99999,
        created_at=now,
        updated_at=now,
    )


def make_category(
    id: str = "c1a7e000-0000-0000-0000-000000000000",
    name: str = "food",
) -> CategoryResponse:
    now = datetime.now(timezone.utc)
    return CategoryResponse(
        id=id,
        name=name,
        created_at=now,
    )
