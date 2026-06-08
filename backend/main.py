from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import webhook, expenses, categories, settings

app = FastAPI(title="Expenses Bot API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten after Vercel URL is known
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
