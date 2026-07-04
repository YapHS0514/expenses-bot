from contextvars import ContextVar
from typing import Optional

from supabase import create_client, Client

from app.config import get_settings

_service_role_singleton: Client | None = None

# Per-request user-scoped client. When set, get_supabase() returns this instead of the
# service-role singleton, so PostgREST sends the user's JWT and RLS enforces auth.uid().
_request_client: ContextVar[Optional[Client]] = ContextVar("_request_client", default=None)


def set_request_client(client: Client):
    """Install a per-request client into the ContextVar. Returns a reset token that
    the caller MUST pass to reset_request_client() when the request is done.
    """
    return _request_client.set(client)


def reset_request_client(reset_token):
    _request_client.reset(reset_token)


def _service_role_client() -> Client:
    global _service_role_singleton
    if _service_role_singleton is None:
        settings = get_settings()
        _service_role_singleton = create_client(
            settings.supabase_url,
            settings.supabase_service_role_key,
        )
    return _service_role_singleton


def get_supabase() -> Client:
    """Return the per-request user client if one has been installed for this request,
    else the service-role singleton. Server-only flows (webhook, telegram_links lookup)
    always get service-role.
    """
    override = _request_client.get()
    if override is not None:
        return override
    return _service_role_client()


def get_supabase_for_user(token: str) -> Client:
    """Fresh Supabase client using the anon key + the end user's JWT.
    All queries go through PostgREST as `authenticated`, so RLS applies as auth.uid().
    """
    settings = get_settings()
    client = create_client(settings.supabase_url, settings.supabase_anon_key)
    client.postgrest.auth(token)
    return client
