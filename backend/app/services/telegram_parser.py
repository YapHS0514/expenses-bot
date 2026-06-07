import asyncio
import re
import sys
from decimal import Decimal, InvalidOperation

from app.database import get_supabase
from app.models.expense import ExpenseCreate, ExpenseUpdate
from app.services.expense_service import (
    create_expense,
    get_by_short_id,
    soft_delete_expense,
    update_expense,
)

HELP_TEXT = """\
💰 Expense Bot

Log expense:
  /food 5.90 caifan
  /transport 2.10 mrt to work

Manage:
  /change_currency  — toggle SGD ↔ MYR
  /remove uuid=a3f7c2b1  — delete entry
  /edit uuid=a3f7c2b1    — view & edit entry

Current currency shown in each logged entry."""

# Commands that must not be interpreted as expense categories
RESERVED_COMMANDS = {"change_currency", "remove", "edit", "start", "help"}

# Pattern for dynamic expense commands: /category amount [description]
EXPENSE_RE = re.compile(
    r"^\/([a-zA-Z][a-zA-Z0-9_]*)[ \t]+(\d+(?:\.\d{1,2})?)(?:[ \t]+(.+))?$"
)

# Pattern for /remove uuid=XXXX
REMOVE_RE = re.compile(r"^\/remove\s+uuid=([a-fA-F0-9\-]+)", re.IGNORECASE)

# Pattern for /edit uuid=XXXX [key=value ...]
EDIT_RE = re.compile(r"^\/edit\s+uuid=([a-fA-F0-9\-]+)(.*)?$", re.IGNORECASE | re.DOTALL)

# Pattern for key=value pairs in /edit (desc captures the rest of the line)
KV_RE = re.compile(r"(\w+)=([^\s]+)")
DESC_RE = re.compile(r"\bdesc=(.+?)(?=\s+(?:category|amount|currency)=|\Z)", re.DOTALL)


async def get_user_currency(telegram_user_id: int) -> str:
    client = get_supabase()

    def _query():
        return (
            client.table("user_settings")
            .select("default_currency")
            .eq("telegram_user_id", telegram_user_id)
            .limit(1)
            .execute()
        )

    loop = asyncio.get_event_loop()
    response = await loop.run_in_executor(None, _query)
    if response.data:
        return response.data[0].get("default_currency", "SGD")
    return "SGD"


async def toggle_currency(telegram_user_id: int) -> str:
    current = await get_user_currency(telegram_user_id)
    new_currency = "MYR" if current == "SGD" else "SGD"

    client = get_supabase()

    def _upsert():
        return (
            client.table("user_settings")
            .upsert(
                {"telegram_user_id": telegram_user_id, "default_currency": new_currency},
                on_conflict="telegram_user_id",
            )
            .execute()
        )

    loop = asyncio.get_event_loop()
    await loop.run_in_executor(None, _upsert)
    return new_currency


async def _handle_change_currency(telegram_user_id: int) -> str:
    new_currency = await toggle_currency(telegram_user_id)
    return f"Currency changed to {new_currency} 🌏"


async def _handle_remove(text: str) -> str:
    match = REMOVE_RE.match(text)
    if not match:
        return "Usage: /remove uuid=a3f7c2b1"
    short_id = match.group(1)
    deleted = await soft_delete_expense(short_id)
    if deleted:
        return f"✅ Expense <code>{short_id}</code> deleted."
    return f"❌ No expense found with id <code>{short_id}</code>."


async def _handle_edit(text: str) -> str:
    match = EDIT_RE.match(text)
    if not match:
        return "Usage: /edit uuid=a3f7c2b1"

    short_id = match.group(1)
    rest = (match.group(2) or "").strip()

    # Extract desc first (may contain spaces), then parse remaining key=value pairs
    desc_match = DESC_RE.search(rest)
    desc_value = desc_match.group(1).strip() if desc_match else None
    rest_for_kv = rest[:desc_match.start()] + rest[desc_match.end():] if desc_match else rest

    kv_pairs = dict(KV_RE.findall(rest_for_kv))
    kv_pairs.pop("uuid", None)
    if desc_value:
        kv_pairs["desc"] = desc_value

    if not kv_pairs:
        # View-only mode: show current values
        expense = await get_by_short_id(short_id)
        if expense is None:
            return f"❌ No expense found with id <code>{short_id}</code>."
        desc_line = f"    Description: {expense.description}" if expense.description else ""
        lines = [
            f"Editing [{short_id}]:",
            f"  Category: {expense.category}",
            f"  Amount: ${expense.amount} {expense.currency}",
        ]
        if expense.description:
            lines.append(f"  Description: {expense.description}")
        lines += [
            "",
            "Reply with fields to update:",
            f"/edit uuid={short_id} category=transport amount=3.50 desc=bus",
            "(Omit fields you don't want to change)",
        ]
        return "\n".join(lines)

    # Build update payload from key=value pairs
    update_data: dict = {}
    if "category" in kv_pairs:
        update_data["category"] = kv_pairs["category"]
    if "amount" in kv_pairs:
        try:
            update_data["amount"] = Decimal(kv_pairs["amount"])
        except InvalidOperation:
            return f"❌ Invalid amount: {kv_pairs['amount']}"
    if "currency" in kv_pairs:
        val = kv_pairs["currency"].upper()
        if val not in ("SGD", "MYR"):
            return "❌ Currency must be SGD or MYR."
        update_data["currency"] = val
    if "desc" in kv_pairs:
        update_data["description"] = kv_pairs["desc"]

    expense_update = ExpenseUpdate(**update_data)
    updated = await update_expense(short_id, expense_update)
    if updated is None:
        return f"❌ No expense found with id <code>{short_id}</code>."

    lines = [
        f"✅ Updated [{short_id}]:",
        f"  Category: {updated.category}",
        f"  Amount: ${updated.amount} {updated.currency}",
    ]
    if updated.description:
        lines.append(f"  Description: {updated.description}")
    return "\n".join(lines)


async def _handle_expense(
    category: str, amount_str: str, description: str | None, telegram_user_id: int
) -> str:
    try:
        amount = Decimal(amount_str)
    except InvalidOperation:
        return f"❌ Invalid amount: {amount_str}"

    currency = await get_user_currency(telegram_user_id)

    data = ExpenseCreate(
        category=category.lower(),
        amount=amount,
        currency=currency,
        description=description,
        source="telegram",
        telegram_user_id=telegram_user_id,
    )
    expense = await create_expense(data)
    short_id = expense.id[:8]

    if description:
        return f"✅ Logged ${amount} {currency} in {category.upper()} — {description} [{short_id}]"
    return f"✅ Logged ${amount} {currency} in {category.upper()} [{short_id}]"


async def handle_update(text: str, telegram_user_id: int) -> str:
    if not text:
        return HELP_TEXT

    text = text.strip()

    # /start or /help
    if text in ("/start", "/help"):
        return HELP_TEXT

    # /change_currency
    if text.startswith("/change_currency"):
        return await _handle_change_currency(telegram_user_id)

    # /remove uuid=XXXX
    if text.startswith("/remove"):
        return await _handle_remove(text)

    # /edit uuid=XXXX [...]
    if text.startswith("/edit"):
        return await _handle_edit(text)

    # Dynamic expense: /category amount [description]
    match = EXPENSE_RE.match(text)
    if match:
        cmd_word = match.group(1).lower()
        if cmd_word not in RESERVED_COMMANDS:
            return await _handle_expense(
                category=match.group(1),
                amount_str=match.group(2),
                description=match.group(3),
                telegram_user_id=telegram_user_id,
            )

    return HELP_TEXT
