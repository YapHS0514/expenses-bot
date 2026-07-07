"""Auth-branch tests for the Telegram webhook.

Guards the constant-time secret check on
`POST /api/webhook/telegram`. No live Telegram or Supabase calls.

Happy path uses a minimal update with no `message` payload so the
handler short-circuits at the top of the try block before any
parser or Supabase code runs. That keeps the test focused on the
403/200 branch and independent of downstream mocks.
"""
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)

# Matches TELEGRAM_WEBHOOK_SECRET set in conftest.py.
CORRECT_SECRET = "test-secret"


def test_valid_secret_returns_ok():
    response = client.post(
        "/api/webhook/telegram",
        headers={"X-Telegram-Bot-Api-Secret-Token": CORRECT_SECRET},
        json={"update_id": 1},
    )
    assert response.status_code == 200
    assert response.json() == {"ok": True}


def test_wrong_secret_returns_403():
    response = client.post(
        "/api/webhook/telegram",
        headers={"X-Telegram-Bot-Api-Secret-Token": "not-the-secret"},
        json={"update_id": 1},
    )
    assert response.status_code == 403
    assert response.json() == {"ok": False, "error": "forbidden"}


def test_missing_secret_header_returns_403():
    response = client.post(
        "/api/webhook/telegram",
        json={"update_id": 1},
    )
    assert response.status_code == 403
    assert response.json() == {"ok": False, "error": "forbidden"}
