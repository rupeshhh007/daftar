from __future__ import annotations

from daftar_api.main import create_app
from fastapi.testclient import TestClient


def test_local_runtime_session_requires_trusted_origin() -> None:
    with TestClient(create_app()) as client:
        denied = client.post(
            "/api/v1/runtime/session", headers={"Origin": "https://attacker.example"}
        )
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "ORIGIN_NOT_ALLOWED"


def test_runtime_session_uses_httponly_cookie_and_csrf() -> None:
    origin = "http://localhost:5173"
    with TestClient(create_app()) as client:
        created = client.post("/api/v1/runtime/session", headers={"Origin": origin})
        assert created.status_code == 200
        assert "HttpOnly" in created.headers["set-cookie"]
        assert "SameSite=strict" in created.headers["set-cookie"]

        missing_csrf = client.post(
            "/api/v1/runtime/auth/start",
            headers={"Origin": origin},
            json={"open_system_browser": False},
        )
        assert missing_csrf.status_code == 401
        assert missing_csrf.json()["error"]["code"] == "LOCAL_SESSION_REQUIRED"

        capabilities = client.get("/api/v1/runtime/capabilities", headers={"Origin": origin})
        assert capabilities.status_code == 200
        assert capabilities.json()["separately_billed_api_enabled"] is False
        assert capabilities.json()["automatic_provider_fallback"] is False
