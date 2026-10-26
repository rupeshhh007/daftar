from __future__ import annotations

import asyncio
import json
import uuid

import httpx
import pytest
from daftar_api import team_identity
from daftar_api.config import Settings
from daftar_api.errors import ApiError


@pytest.fixture
def identity_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings(
        _env_file=None,
        deployment_mode="hosted",
        supabase_url="https://identity.example.com",
        supabase_publishable_key="test-publishable-key",
    )
    monkeypatch.setattr(team_identity, "get_settings", lambda: settings)


def test_email_code_protocol_keeps_provider_tokens_on_the_server(
    identity_settings: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[httpx.Request] = []
    user_id = uuid.uuid4()

    def handle(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        assert request.headers["apikey"] == "test-publishable-key"
        if request.url.path.endswith("/otp"):
            return httpx.Response(200, json={})
        return httpx.Response(
            200,
            json={
                "access_token": "provider-access-secret",
                "refresh_token": "provider-refresh-secret",
                "user": {
                    "id": str(user_id),
                    "email": "person@example.com",
                    "email_confirmed_at": "2026-10-26T00:00:00Z",
                },
            },
        )

    original = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: original(**kwargs, transport=httpx.MockTransport(handle)),
    )
    asyncio.run(team_identity.request_code("person@example.com"))
    identity = asyncio.run(team_identity.verify_code("person@example.com", "123456"))
    assert identity.id == user_id and identity.email == "person@example.com"
    assert not hasattr(identity, "access_token") and not hasattr(identity, "refresh_token")
    assert json.loads(calls[0].content) == {"email": "person@example.com", "create_user": True}
    assert json.loads(calls[1].content) == {
        "email": "person@example.com",
        "token": "123456",
        "type": "email",
    }
    assert [call.url.path for call in calls] == ["/auth/v1/otp", "/auth/v1/verify"]


@pytest.mark.parametrize(
    "status,code", [(400, "SIGN_IN_FAILED"), (429, "AUTH_RATE_LIMITED"), (503, "AUTH_UNAVAILABLE")]
)
def test_provider_errors_are_sanitized(
    identity_settings: None, monkeypatch: pytest.MonkeyPatch, status: int, code: str
) -> None:
    original = httpx.AsyncClient
    transport = httpx.MockTransport(
        lambda _request: httpx.Response(status, json={"message": "secret-provider-token"})
    )
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kwargs: original(**kwargs, transport=transport)
    )
    with pytest.raises(ApiError) as error:
        asyncio.run(team_identity.verify_code("person@example.com", "123456"))
    assert error.value.code == code
    assert "secret-provider-token" not in error.value.message


@pytest.mark.parametrize(
    "override",
    [
        {"email": None},
        {"email": "different@example.com"},
        {"email_confirmed_at": None},
        {"is_anonymous": True},
        {"id": "invalid"},
    ],
)
def test_identity_requires_the_matching_verified_email(
    identity_settings: None, monkeypatch: pytest.MonkeyPatch, override: dict[str, object]
) -> None:
    async def fake(_path: str, _payload: dict[str, object]) -> dict[str, object]:
        return {
            "user": {
                "id": str(uuid.uuid4()),
                "email": "person@example.com",
                "email_confirmed_at": "2026-10-26T00:00:00Z",
                **override,
            }
        }

    monkeypatch.setattr(team_identity, "auth_request", fake)
    with pytest.raises(ApiError):
        asyncio.run(team_identity.verify_code("person@example.com", "123456"))
