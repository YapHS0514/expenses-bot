"""User-settings row: UI-state fields (onboarding tour dismissal today,
ToS ack under PR6). Currency lives on the same table but is read/written
via telegram_parser.get_user_currency / toggle_currency for historical
reasons — don't consolidate here without also moving that.

Missing row means "nothing dismissed"; get_onboarding_prefs returns default
nulls, patch_onboarding_prefs upserts.
"""
import asyncio
from datetime import datetime, timezone

from app.database import get_supabase
from app.models.user_settings import OnboardingPrefsResponse


def _parse_dt(v):
    if isinstance(v, str):
        return datetime.fromisoformat(v.replace("Z", "+00:00"))
    return v


def _row_to_prefs(row: dict | None) -> OnboardingPrefsResponse:
    if row is None:
        return OnboardingPrefsResponse()
    return OnboardingPrefsResponse(
        onboarding_completed_at=_parse_dt(row.get("onboarding_completed_at")),
        tour_dismissed_at=_parse_dt(row.get("tour_dismissed_at")),
        terms_accepted_at=_parse_dt(row.get("terms_accepted_at")),
    )


async def get_onboarding_prefs(user_id: str) -> OnboardingPrefsResponse:
    client = get_supabase()
    response = await asyncio.to_thread(
        lambda: client.table("user_settings")
        .select("onboarding_completed_at, tour_dismissed_at, terms_accepted_at")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    row = response.data[0] if response.data else None
    return _row_to_prefs(row)


async def patch_onboarding_prefs(
    user_id: str, patch: dict
) -> OnboardingPrefsResponse:
    """Upsert. `patch` is the caller-provided partial dict from
    `model_dump(exclude_unset=True)` — only fields the client actually
    sent (including explicit nulls) are applied.
    """
    client = get_supabase()

    def _to_iso(v):
        return v.isoformat() if isinstance(v, datetime) else v

    payload = {
        "user_id": user_id,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    for k, v in patch.items():
        payload[k] = _to_iso(v)

    def _upsert():
        return (
            client.table("user_settings")
            .upsert(payload, on_conflict="user_id")
            .execute()
        )

    response = await asyncio.to_thread(_upsert)
    row = response.data[0] if response.data else None
    return _row_to_prefs(row)
