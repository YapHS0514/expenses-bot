import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import webhook, expenses, categories, settings, analytics
from app.config import get_settings

_settings = get_settings()


def _scrub_pii(event, _hint):
    """Strip email, auth headers, auth cookies, user_id before shipping."""
    if event.get("user"):
        event["user"].pop("email", None)
        event["user"].pop("ip_address", None)
    req = event.get("request") or {}
    headers = req.get("headers") or {}
    for h in ("Authorization", "authorization", "Cookie", "cookie"):
        headers.pop(h, None)
    cookies = req.get("cookies") or {}
    for c in ("access_token", "refresh_token", "has_session"):
        cookies.pop(c, None)
    extra = event.get("extra") or {}
    extra.pop("user_id", None)
    return event


if _settings.sentry_dsn:
    import sentry_sdk
    from sentry_sdk.integrations.fastapi import FastApiIntegration
    from sentry_sdk.integrations.starlette import StarletteIntegration

    sentry_sdk.init(
        dsn=_settings.sentry_dsn,
        environment=_settings.environment,
        release=os.getenv("FLY_MACHINE_VERSION") or os.getenv("GIT_SHA"),
        traces_sample_rate=0.1 if _settings.environment == "production" else 1.0,
        send_default_pii=False,
        integrations=[FastApiIntegration(), StarletteIntegration()],
        before_send=_scrub_pii,
    )

app = FastAPI(title="Expenses Bot API")

_origins = [o.strip() for o in _settings.allowed_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=False,  # backend uses bearer JWT, not cookies
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(webhook.router, prefix="/api")
app.include_router(expenses.router, prefix="/api")
app.include_router(categories.router, prefix="/api")
app.include_router(settings.router, prefix="/api")
app.include_router(analytics.router, prefix="/api")


@app.get("/health")
async def health():
    return {"status": "ok"}
