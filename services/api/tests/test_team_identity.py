from __future__ import annotations

import asyncio
import json
import uuid
from typing import Any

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


@pytest.mark.parametrize("outcome", [200, 302, 401, 503, "timeout"])
def test_auth_availability_checks_the_identity_provider(
    identity_settings: None, monkeypatch: pytest.MonkeyPatch, outcome: int | str
) -> None:
    def handle(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        assert request.url == "https://identity.example.com/auth/v1/health"
        assert request.headers["apikey"] == "test-publishable-key"
        if not isinstance(outcome, int):
            raise httpx.ConnectTimeout("private provider details", request=request)
        return httpx.Response(outcome, headers={"Location": "https://other.example.com/"})

    original = httpx.Client
    monkeypatch.setattr(
        httpx, "Client", lambda **kwargs: original(**kwargs, transport=httpx.MockTransport(handle))
    )
    if outcome == 200:
        team_identity.require_auth_available()
    else:
        with pytest.raises(ApiError) as error:
            team_identity.require_auth_available()
        assert error.value.status_code == 503 and error.value.code == "AUTH_UNAVAILABLE"
        assert "private provider details" not in error.value.message


@pytest.mark.parametrize("first", ["timeout", 502, 503, 504, 401, 429])
def test_github_probe_retries_only_transient_failures(
    identity_settings: None, monkeypatch: pytest.MonkeyPatch, first: int | str
) -> None:
    calls = 0

    def handle(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1 and first == "timeout":
            raise httpx.ReadTimeout("cold start", request=request)
        return httpx.Response(int(first) if calls == 1 else 200)

    original = httpx.Client
    monkeypatch.setattr(
        httpx, "Client", lambda **kwargs: original(**kwargs, transport=httpx.MockTransport(handle))
    )
    if first in {401, 429}:
        with pytest.raises(ApiError):
            team_identity.require_auth_available()
        assert calls == 1
    else:
        team_identity.require_auth_available()
        assert calls == 2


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


@pytest.mark.parametrize("shape", ["legacy", "versioned", "header"])
def test_email_sending_limit_is_distinct_and_has_bounded_retry(
    identity_settings: None, monkeypatch: pytest.MonkeyPatch, shape: str
) -> None:
    original = httpx.AsyncClient
    body = {"error_code" if shape == "legacy" else "code": "over_email_send_rate_limit"}
    headers = {"Retry-After": "private-not-a-number"}
    if shape == "header":
        headers["x-sb-error-code"] = "over_email_send_rate_limit"
        body = {"code": "429"}
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: original(
            **kwargs,
            transport=httpx.MockTransport(
                lambda _: httpx.Response(429, json=body, headers=headers)
            ),
        ),
    )
    with pytest.raises(ApiError) as error:
        asyncio.run(team_identity.request_link("person@example.com", "challenge"))
    assert error.value.code == "AUTH_EMAIL_LIMIT"
    assert error.value.retry_after == 3600
    assert "private-not-a-number" not in error.value.message


def test_github_exchange_requires_verified_email_and_github_identity(
    identity_settings: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    user_id = uuid.uuid4()
    body: dict[str, Any] = {
        "access_token": "discard-supabase-token",
        "provider_token": "discard-github-token",
        "user": {
            "id": str(user_id),
            "email": "person@example.com",
            "email_confirmed_at": "2026-10-26T00:00:00Z",
            "identities": [{"provider": "github"}],
        },
    }
    original = httpx.AsyncClient

    def handle(request: httpx.Request) -> httpx.Response:
        assert request.url.params["grant_type"] == "pkce"
        assert json.loads(request.content) == {
            "auth_code": "one-time-code",
            "code_verifier": "server-only-verifier",
        }
        return httpx.Response(200, json=body)

    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: original(**kwargs, transport=httpx.MockTransport(handle)),
    )
    verified = asyncio.run(team_identity.exchange_github("one-time-code", "server-only-verifier"))
    assert verified == team_identity.VerifiedUser(user_id, "person@example.com")
    body["user"]["identities"] = [{"provider": "email"}]
    with pytest.raises(ApiError):
        asyncio.run(team_identity.exchange_github("one-time-code", "server-only-verifier"))
