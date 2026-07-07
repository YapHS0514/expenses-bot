from functools import lru_cache
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    supabase_url: str
    supabase_service_role_key: str
    supabase_anon_key: str
    telegram_bot_token: str
    telegram_webhook_secret: str
    # Public @-handle of the shared bot, e.g. "LedgerExpensesBot".
    # Shown to users in link-flow instructions. No leading @.
    telegram_bot_username: str = "LedgerExpensesBot"
    # Comma-separated list of origins allowed by CORS.
    # Empty default = no cross-origin allowed (safe fallback).
    allowed_origins: str = ""
    # Sentry DSN. Empty = SDK no-ops (dev/test default).
    sentry_dsn: str = ""
    # Used for sample-rate branching + Sentry environment tag.
    environment: str = "development"

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


@lru_cache()
def get_settings() -> Settings:
    return Settings()
