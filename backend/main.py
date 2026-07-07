from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import webhook, expenses, categories, settings
from app.config import get_settings

app = FastAPI(title="Expenses Bot API")

_settings = get_settings()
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


@app.get("/health")
async def health():
    return {"status": "ok"}
