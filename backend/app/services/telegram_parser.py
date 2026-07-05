import asyncio
import re
from decimal import Decimal, InvalidOperation
from typing import Optional

from app.database import get_supabase
from app.models.expense import ExpenseCreate, ExpenseUpdate
from app.services.category_service import (
    CategoryExistsError,
    UnknownCategoryError,
    create_category,
    delete_category,
    list_categories,
)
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

Categories:
  /categories            — list all categories
  /addcategory drinks    — add a new category
  /delcategory drinks    — remove a category

Current currency shown in each logged entry."""

NOT_LINKED_TEXT = (
    "🔗 Your Telegram account isn't linked yet.\n\n"
    "1. Open the web app → Settings → Link Telegram\n"
    "2. Generate a code (valid 15 min)\n"
    "3. Send me: <code>/link YOUR_CODE</code>"
)

RESERVED_COMMANDS = {
    "change_currency",
    "remove",
    "edit",
    "start",
    "help",
    "categories",
    "addcategory",
    "delcategory",
}

EXPENSE_RE = re.compile(
    r"^\/([a-zA-Z][a-zA-Z0-9_]*)[ \t]+(\d+(?:\.\d{1,2})?)(?:[ \t]+(.+))?$"
)
REMOVE_RE = re.compile(r"^\/remove\s+uuid=([a-fA-F0-9\-]+)", re.IGNORECASE)
EDIT_RE = re.compile(r"^\/edit\s+uuid=([a-fA-F0-9\-]+)(.*)?$", re.IGNORECASE | re.DOTALL)
ADDCATEGORY_RE = re.compile(r"^\/addcategory\s+([a-zA-Z][a-zA-Z0-9_]*)\s*$", re.IGNORECASE)
DELCATEGORY_RE = re.compile(r"^\/delcategory\s+([a-zA-Z][a-zA-Z0-9_]*)\s*$", re.IGNORECASE)

KV_RE = re.compile(r"(\w+)=([^\s]+)")
DESC_RE = re.compile(r"\bdesc=(.+?)(?=\s+(?:category|amount|currency)=|\Z)", re.DOTALL)


async def resolve_user_id_from_telegram(telegram_user_id: int) -> Optional[str]:
    """Look up the linked Supabase user_id for a Telegram user, or None if unlinked."""
    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("telegram_links")
        .select("user_id")
        .eq("telegram_user_id", telegram_user_id)
        .limit(1)
        .execute()
    )
    if response.data:
        return response.data[0]["user_id"]
    return None


async def get_user_currency(user_id: str) -> str:
    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("user_settings")
        .select("default_currency")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if response.data:
        return response.data[0].get("default_currency", "SGD")
    return "SGD"


async def toggle_currency(user_id: str) -> str:
    current = await get_user_currency(user_id)
    new_currency = "MYR" if current == "SGD" else "SGD"
    client = get_supabase()
    await asyncio.to_thread(
        lambda: client.table("user_settings")
        .upsert(
            {"user_id": user_id, "default_currency": new_currency},
            on_conflict="user_id",
        )
        .execute()
    )
    return new_currency


async def _handle_remove(user_id: str, text: str) -> str:
    match = REMOVE_RE.match(text)
    if not match:
        return "Usage: /remove uuid=a3f7c2b1"
    short_id = match.group(1)
    deleted = await soft_delete_expense(user_id, short_id)
    if deleted:
        return f"✅ Expense <code>{short_id}</code> deleted."
    return f"❌ No expense found with id <code>{short_id}</code>."


async def _handle_edit(user_id: str, text: str) -> str:
    match = EDIT_RE.match(text)
    if not match:
        return "Usage: /edit uuid=a3f7c2b1"

    short_id = match.group(1)
    rest = (match.group(2) or "").strip()

    desc_match = DESC_RE.search(rest)
    desc_value = desc_match.group(1).strip() if desc_match else None
    rest_for_kv = rest[:desc_match.start()] + rest[desc_match.end():] if desc_match else rest

    kv_pairs = dict(KV_RE.findall(rest_for_kv))
    kv_pairs.pop("uuid", None)
    if desc_value:
        kv_pairs["desc"] = desc_value

    if not kv_pairs:
        expense = await get_by_short_id(user_id, short_id)
        if expense is None:
            return f"❌ No expense found with id <code>{short_id}</code>."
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
    try:
        updated = await update_expense(user_id, short_id, expense_update)
    except UnknownCategoryError as exc:
        return f"❌ {exc}. Send /categories to see valid options."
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


async def _handle_list_categories(user_id: str) -> str:
    categories = await list_categories(user_id)
    if not categories:
        return "📂 No categories configured yet. Use /addcategory <name> to add one."
    lines = ["📂 Categories:"]
    lines += [f"• {c.name}" for c in categories]
    return "\n".join(lines)


async def _handle_add_category(user_id: str, text: str) -> str:
    match = ADDCATEGORY_RE.match(text)
    if not match:
        return "Usage: /addcategory drinks"
    name = match.group(1).lower()
    try:
        category = await create_category(user_id, name)
    except CategoryExistsError:
        return f"❌ Category '{name}' already exists."
    return f"✅ Category '{category.name}' added."


async def _handle_del_category(user_id: str, text: str) -> str:
    match = DELCATEGORY_RE.match(text)
    if not match:
        return "Usage: /delcategory drinks"
    name = match.group(1).lower()
    deleted = await delete_category(user_id, name)
    if deleted:
        return f"✅ Category '{name}' removed."
    return f"❌ No category found with name '{name}'."


async def _handle_expense(
    user_id: str,
    category: str,
    amount_str: str,
    description: str | None,
    telegram_user_id: int,
) -> str:
    try:
        amount = Decimal(amount_str)
    except InvalidOperation:
        return f"❌ Invalid amount: {amount_str}"

    currency = await get_user_currency(user_id)
    data = ExpenseCreate(
        category=category.lower(),
        amount=amount,
        currency=currency,
        description=description,
        source="telegram",
        telegram_user_id=telegram_user_id,
    )
    try:
        expense = await create_expense(user_id, data)
    except UnknownCategoryError as exc:
        return f"❌ {exc}. Send /categories to see valid options."
    short_id = expense.id[:8]

    if description:
        return f"✅ Logged ${amount} {currency} in {category.upper()} — {description} [{short_id}]"
    return f"✅ Logged ${amount} {currency} in {category.upper()} [{short_id}]"


async def handle_update(text: str, telegram_user_id: int, user_id: str) -> str:
    if not text:
        return HELP_TEXT

    text = text.strip()

    if text in ("/start", "/help"):
        return HELP_TEXT

    if text.startswith("/change_currency"):
        new_currency = await toggle_currency(user_id)
        return f"Currency changed to {new_currency} 🌏"

    if text.startswith("/remove"):
        return await _handle_remove(user_id, text)

    if text.startswith("/edit"):
        return await _handle_edit(user_id, text)

    if text.startswith("/categories"):
        return await _handle_list_categories(user_id)

    if text.startswith("/addcategory"):
        return await _handle_add_category(user_id, text)

    if text.startswith("/delcategory"):
        return await _handle_del_category(user_id, text)

    match = EXPENSE_RE.match(text)
    if match:
        cmd_word = match.group(1).lower()
        if cmd_word not in RESERVED_COMMANDS:
            return await _handle_expense(
                user_id=user_id,
                category=match.group(1),
                amount_str=match.group(2),
                description=match.group(3),
                telegram_user_id=telegram_user_id,
            )

    return HELP_TEXT
