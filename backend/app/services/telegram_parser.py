import asyncio
import html
import re
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from typing import Optional

from app.database import get_supabase
from app.models.expense import ExpenseCreate, ExpenseResponse, ExpenseUpdate
from app.services import pending_actions
from app.services.category_service import (
    CategoryExistsError,
    UnknownCategoryError,
    create_category,
    delete_category,
    list_categories,
)
from app.services.expense_service import (
    create_expense,
    find_candidates_by_short_id,
    get_by_id,
    list_expenses_in_range,
    soft_delete_by_id,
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
  /choose 1              — pick an option when a command finds multiple matches

Categories:
  /categories            — list all categories
  /addcategory drinks    — add a new category
  /delcategory drinks    — remove a category

Summary:
  /today                 — list today's expenses
  /month                 — total spent this month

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
    "choose",
    "start",
    "help",
    "categories",
    "addcategory",
    "delcategory",
    "today",
    "month",
}

# Users are in SG/MY (both UTC+8, no DST) while created_at is stored in UTC,
# so "today" / "this month" must be cut on UTC+8 edges — UTC days would push
# midnight–8am entries into the previous day.
LOCAL_TZ = timezone(timedelta(hours=8), "SGT")
CURRENCY_ORDER = ("SGD", "MYR")

EXPENSE_RE = re.compile(
    r"^\/([a-zA-Z][a-zA-Z0-9_]*)[ \t]+(\d+(?:\.\d{1,2})?)(?:[ \t]+(.+))?$"
)
# Fallback for a bad-looking expense log — captures the category word and the
# next non-space token so we can return a targeted "invalid amount" message
# instead of silently falling through to HELP_TEXT. Only used when EXPENSE_RE
# fails to match.
EXPENSE_ATTEMPT_RE = re.compile(
    r"^\/([a-zA-Z][a-zA-Z0-9_]*)[ \t]+(\S+)(?:[ \t]+(.+))?$", re.DOTALL
)
REMOVE_RE = re.compile(r"^\/remove\s+uuid=([a-fA-F0-9\-]+)", re.IGNORECASE)
EDIT_RE = re.compile(r"^\/edit\s+uuid=([a-fA-F0-9\-]+)(.*)?$", re.IGNORECASE | re.DOTALL)
CHOOSE_RE = re.compile(r"^\/choose\s+(\d+)\s*$", re.IGNORECASE)
ADDCATEGORY_RE = re.compile(r"^\/addcategory\s+([a-zA-Z][a-zA-Z0-9_]*)\s*$", re.IGNORECASE)
DELCATEGORY_RE = re.compile(r"^\/delcategory\s+([a-zA-Z][a-zA-Z0-9_]*)\s*$", re.IGNORECASE)
# Whole-word only, so a category like /monthly still logs as an expense.
TODAY_RE = re.compile(r"^\/today(?:\s|$)", re.IGNORECASE)
MONTH_RE = re.compile(r"^\/month(?:\s|$)", re.IGNORECASE)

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


def _format_success(header: str, exp: ExpenseResponse) -> str:
    """Multi-line success block so the user can visually confirm the entry."""
    short_id = exp.id[:8]
    lines = [
        f"{header} [{short_id}]:",
        f"  Category: {exp.category}",
        f"  Amount: ${exp.amount} {exp.currency}",
    ]
    if exp.description:
        lines.append(f"  Description: {exp.description}")
    return "\n".join(lines)


def _format_candidate_line(index: int, exp: ExpenseResponse) -> str:
    line = f"  {index}. {exp.category} ${exp.amount} {exp.currency}"
    if exp.description:
        line += f" — {exp.description}"
    return line


def _format_disambiguation(short_id: str, candidates: list[ExpenseResponse]) -> str:
    lines = [f"⚠️ {len(candidates)} entries match {short_id}:"]
    lines += [_format_candidate_line(i + 1, c) for i, c in enumerate(candidates)]
    lines.append(
        "Type <code>/choose &lt;number&gt;</code> to confirm which entry you are referring to."
    )
    return "\n".join(lines)


def _parse_edit_fields(rest: str) -> dict:
    """Parse the free-form edit tail into a {field: raw_string} map.
    Empty dict means view mode."""
    desc_match = DESC_RE.search(rest)
    desc_value = desc_match.group(1).strip() if desc_match else None
    rest_for_kv = rest[:desc_match.start()] + rest[desc_match.end():] if desc_match else rest

    kv = dict(KV_RE.findall(rest_for_kv))
    kv.pop("uuid", None)
    if desc_value:
        kv["desc"] = desc_value
    return kv


def _build_update_from_kv(kv: dict) -> tuple[Optional[ExpenseUpdate], Optional[str]]:
    """Return (update, error). error is a user-visible reason on failure."""
    update_data: dict = {}
    if "category" in kv:
        update_data["category"] = kv["category"]
    if "amount" in kv:
        try:
            update_data["amount"] = Decimal(kv["amount"])
        except InvalidOperation:
            return None, f"❌ Invalid amount: {kv['amount']}"
    if "currency" in kv:
        val = kv["currency"].upper()
        if val not in ("SGD", "MYR"):
            return None, "❌ Currency must be SGD or MYR."
        update_data["currency"] = val
    if "desc" in kv:
        update_data["description"] = kv["desc"]
    return ExpenseUpdate(**update_data), None


def _edit_view_text(exp: ExpenseResponse) -> str:
    short_id = exp.id[:8]
    lines = [
        f"Editing [{short_id}]:",
        f"  Category: {exp.category}",
        f"  Amount: ${exp.amount} {exp.currency}",
    ]
    if exp.description:
        lines.append(f"  Description: {exp.description}")
    lines += [
        "",
        "Reply with fields to update:",
        f"/edit uuid={short_id} category=transport amount=3.50 desc=bus",
        "(Omit fields you don't want to change)",
    ]
    return "\n".join(lines)


async def _handle_remove(user_id: str, telegram_user_id: int, text: str) -> str:
    match = REMOVE_RE.match(text)
    if not match:
        return "Usage: /remove uuid=a3f7c2b1"
    short_id = match.group(1)
    candidates = await find_candidates_by_short_id(user_id, short_id)
    if not candidates:
        return f"❌ No expense found with id <code>{short_id}</code>."
    if len(candidates) == 1:
        exp = candidates[0]
        deleted = await soft_delete_by_id(user_id, exp.id)
        if not deleted:
            return f"❌ No expense found with id <code>{short_id}</code>."
        return _format_success("✅ Deleted", exp)

    await pending_actions.upsert_pending(
        telegram_user_id=telegram_user_id,
        action="remove",
        candidate_ids=[c.id for c in candidates],
    )
    return _format_disambiguation(short_id, candidates)


async def _handle_edit(user_id: str, telegram_user_id: int, text: str) -> str:
    match = EDIT_RE.match(text)
    if not match:
        return "Usage: /edit uuid=a3f7c2b1"

    short_id = match.group(1)
    rest = (match.group(2) or "").strip()

    kv = _parse_edit_fields(rest)

    if not kv:
        # View mode
        candidates = await find_candidates_by_short_id(user_id, short_id)
        if not candidates:
            return f"❌ No expense found with id <code>{short_id}</code>."
        if len(candidates) == 1:
            return _edit_view_text(candidates[0])
        await pending_actions.upsert_pending(
            telegram_user_id=telegram_user_id,
            action="edit_view",
            candidate_ids=[c.id for c in candidates],
        )
        return _format_disambiguation(short_id, candidates)

    # Update mode
    expense_update, error = _build_update_from_kv(kv)
    if error is not None:
        return error

    candidates = await find_candidates_by_short_id(user_id, short_id)
    if not candidates:
        return f"❌ No expense found with id <code>{short_id}</code>."
    if len(candidates) == 1:
        return await _apply_update(user_id, candidates[0].id, expense_update, short_id)

    await pending_actions.upsert_pending(
        telegram_user_id=telegram_user_id,
        action="edit_update",
        candidate_ids=[c.id for c in candidates],
        edit_payload=_serialize_update(expense_update),
    )
    return _format_disambiguation(short_id, candidates)


def _serialize_update(update: ExpenseUpdate) -> dict:
    """JSONB-safe dict for storage in bot_pending_actions.edit_payload."""
    payload = update.model_dump(exclude_none=True)
    if "amount" in payload:
        payload["amount"] = str(payload["amount"])
    return payload


def _deserialize_update(payload: dict) -> ExpenseUpdate:
    kwargs = dict(payload)
    if "amount" in kwargs and kwargs["amount"] is not None:
        kwargs["amount"] = Decimal(str(kwargs["amount"]))
    return ExpenseUpdate(**kwargs)


async def _apply_update(
    user_id: str, target_id: str, update: ExpenseUpdate, short_id_for_error: str
) -> str:
    try:
        updated = await update_expense(user_id, target_id, update)
    except UnknownCategoryError as exc:
        return f"❌ {exc}. Type /categories to see existing categories."
    if updated is None:
        return f"❌ No expense found with id <code>{short_id_for_error}</code>."
    return _format_success("✅ Updated", updated)


async def _handle_choose(user_id: str, telegram_user_id: int, text: str) -> str:
    match = CHOOSE_RE.match(text)
    if not match:
        return "Usage: /choose 1"
    choice = int(match.group(1))

    pending = await pending_actions.get_pending(telegram_user_id)
    if pending is None:
        return (
            "❌ Nothing pending. Run /remove or /edit first "
            "(pending choices expire after 15 minutes)."
        )
    if choice < 1 or choice > len(pending.candidate_ids):
        return f"❌ Invalid choice — pick between 1 and {len(pending.candidate_ids)}."

    target_id = pending.candidate_ids[choice - 1]
    action = pending.action

    if action == "remove":
        target = await get_by_id(user_id, target_id)
        if target is None:
            await pending_actions.clear_pending(telegram_user_id)
            return "❌ That entry no longer exists. Run /remove again."
        deleted = await soft_delete_by_id(user_id, target_id)
        await pending_actions.clear_pending(telegram_user_id)
        if not deleted:
            return "❌ That entry no longer exists. Run /remove again."
        return _format_success("✅ Deleted", target)

    if action == "edit_view":
        target = await get_by_id(user_id, target_id)
        await pending_actions.clear_pending(telegram_user_id)
        if target is None:
            return "❌ That entry no longer exists. Run /edit again."
        return _edit_view_text(target)

    if action == "edit_update":
        update = _deserialize_update(pending.edit_payload or {})
        short_id = target_id[:8]
        reply = await _apply_update(user_id, target_id, update, short_id)
        await pending_actions.clear_pending(telegram_user_id)
        return reply

    return "❌ Unknown pending action."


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


def _now() -> datetime:
    return datetime.now(LOCAL_TZ)


def _utc_iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat()


def _format_totals(expenses: list[ExpenseResponse]) -> str:
    """One `$X.XX CUR` per currency with spend, joined — never converted or
    summed across currencies, same as the web analytics."""
    totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    for exp in expenses:
        totals[exp.currency] += exp.amount
    ordered = sorted(
        totals,
        key=lambda c: CURRENCY_ORDER.index(c) if c in CURRENCY_ORDER else len(CURRENCY_ORDER),
    )
    return " · ".join(f"${totals[c]:.2f} {c}" for c in ordered)


def _format_today_line(exp: ExpenseResponse) -> str:
    time = exp.created_at.astimezone(LOCAL_TZ).strftime("%H:%M")
    line = f"• {time}  {exp.category} ${exp.amount:.2f} {exp.currency}"
    if exp.description:
        line += f" — {html.escape(exp.description)}"
    return line + f" [{exp.id[:8]}]"


async def _handle_today(user_id: str) -> str:
    now = _now().astimezone(LOCAL_TZ)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    end = start + timedelta(days=1)
    expenses = await list_expenses_in_range(user_id, _utc_iso(start), _utc_iso(end))
    if not expenses:
        return "📅 Nothing logged today."
    lines = [f"📅 Today — {now:%a} {now.day} {now:%b}:"]
    lines += [_format_today_line(e) for e in expenses]
    lines += ["", f"Total: {_format_totals(expenses)}"]
    return "\n".join(lines)


async def _handle_month(user_id: str) -> str:
    now = _now().astimezone(LOCAL_TZ)
    start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    end = (start + timedelta(days=32)).replace(day=1)
    expenses = await list_expenses_in_range(user_id, _utc_iso(start), _utc_iso(end))
    label = f"{start:%B %Y}"
    if not expenses:
        return f"📆 Nothing logged in {label} yet."
    return f"📆 {label} so far: {_format_totals(expenses)}"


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
        return f"❌ {exc}. Type /categories to see existing categories."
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
        return await _handle_remove(user_id, telegram_user_id, text)

    if text.startswith("/edit"):
        return await _handle_edit(user_id, telegram_user_id, text)

    if text.startswith("/choose"):
        return await _handle_choose(user_id, telegram_user_id, text)

    if text.startswith("/categories"):
        return await _handle_list_categories(user_id)

    if text.startswith("/addcategory"):
        return await _handle_add_category(user_id, text)

    if text.startswith("/delcategory"):
        return await _handle_del_category(user_id, text)

    if TODAY_RE.match(text):
        return await _handle_today(user_id)

    if MONTH_RE.match(text):
        return await _handle_month(user_id)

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

    # EXPENSE_RE failed. If the shape still looks like an expense-log attempt
    # (a category word + a non-space token), give a targeted error instead of
    # dumping HELP_TEXT — the user knew they were logging an expense, they just
    # mistyped something.
    attempt = EXPENSE_ATTEMPT_RE.match(text)
    if attempt and attempt.group(1).lower() not in RESERVED_COMMANDS:
        amount_token = attempt.group(2)
        return (
            f"❌ Invalid amount <code>{amount_token}</code>. "
            "Amount must be a number like <code>5.90</code> (max 2 decimals)."
        )

    return HELP_TEXT
