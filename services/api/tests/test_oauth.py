from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, cast
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from daftar_api.domain import RuntimeAccountState
from daftar_api.errors import ApiError
from daftar_api.models import RuntimeAccount
from daftar_api.oauth import AuthorizationAttempt, CredentialRecord, OAuthManager
from sqlalchemy.orm import Session


class MemoryCredentialStore:
    def __init__(self) -> None:
        self.records: dict[uuid.UUID, CredentialRecord] = {}

    def get(self, account_id: uuid.UUID) -> CredentialRecord | None:
        return self.records.get(account_id)

    def set(self, account_id: uuid.UUID, record: CredentialRecord) -> None:
        self.records[account_id] = record

    def delete(self, account_id: uuid.UUID) -> None:
        self.records.pop(account_id, None)


def test_oauth_start_uses_dynamic_registration_pkce_and_no_secret(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    opened: list[str] = []

    def open_browser(url: str) -> bool:
        opened.append(url)
        return True

    monkeypatch.setattr(
        "daftar_api.oauth.load_or_create_host_id",
        lambda: f"urn:uuid:{uuid.UUID('11111111-1111-4111-8111-111111111111')}",
    )
    monkeypatch.setattr("daftar_api.oauth.webbrowser.open", open_browser)
    manager = OAuthManager(MemoryCredentialStore())

    async def run() -> tuple[AuthorizationAttempt, bool]:
        return await manager.start(Session(), None, True)

    attempt, browser_opened = asyncio.run(run())
    assert browser_opened is True
    query = parse_qs(urlparse(opened[0]).query)
    assert query["client_id"] == ["dynamic_agent_client"]
    assert query["agent_name_hint"] == ["Daftar"]
    assert query["code_challenge_method"] == ["S256"]
    assert query["state"] == [attempt.state]
    assert query["nonce"] == [attempt.nonce]
    assert query["redirect_uri"][0].startswith("http://127.0.0.1:")
    assert "client_secret" not in query
    assert "access_token" not in opened[0]


class FakeSession:
    def __init__(self, account: RuntimeAccount) -> None:
        self.account = account
        self.commits = 0

    def scalar(self, _statement):  # type: ignore[no-untyped-def]
        return self.account

    def commit(self) -> None:
        self.commits += 1


class CountingRefreshManager(OAuthManager):
    def __init__(self, store: MemoryCredentialStore) -> None:
        super().__init__(store)
        self.refresh_count = 0

    async def _refresh(self, account: RuntimeAccount, record: CredentialRecord) -> CredentialRecord:
        del account
        self.refresh_count += 1
        await asyncio.sleep(0.01)
        return record.model_copy(
            update={
                "access_token": "fresh-token",
                "expires_at": datetime.now(UTC) + timedelta(hours=1),
            }
        )


def credential_record(account: RuntimeAccount) -> CredentialRecord:
    return CredentialRecord(
        issuer=account.issuer,
        subject=account.subject,
        client_id=account.client_id,
        ext_agent_host_id=f"urn:uuid:{uuid.uuid4()}",
        id_token="id-token",
        access_token="expired-token",
        refresh_token="refresh-token",
        expires_at=datetime.now(UTC) - timedelta(minutes=1),
        scopes=["chatgpt.tokens.use.direct"],
    )


def test_access_token_refresh_is_single_flight() -> None:
    account = RuntimeAccount(
        id=uuid.uuid4(),
        issuer="https://auth.openai.com",
        subject="subject",
        client_id="client",
        state=RuntimeAccountState.CONNECTED.value,
        scopes=["chatgpt.tokens.use.direct"],
        active=True,
        expires_at=datetime.now(UTC) - timedelta(minutes=1),
    )
    store = MemoryCredentialStore()
    store.set(account.id, credential_record(account))
    manager = CountingRefreshManager(store)
    session = cast(Session, FakeSession(account))

    async def run() -> list[str]:
        results = await asyncio.gather(*(manager.access_token(session) for _ in range(8)))
        return [token for _account, token in results]

    assert asyncio.run(run()) == ["fresh-token"] * 8
    assert manager.refresh_count == 1


def test_explicit_planning_account_does_not_follow_the_global_selection(
    db_session: Session,
) -> None:
    store = MemoryCredentialStore()
    account = RuntimeAccount(
        id=uuid.uuid4(),
        issuer="https://auth.openai.com",
        subject=f"planner-{uuid.uuid4()}",
        client_id="planning-test",
        state=RuntimeAccountState.CONNECTED.value,
        scopes=["chatgpt.tokens.use.direct"],
        active=False,
        expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    db_session.add(account)
    db_session.flush()
    store.set(
        account.id,
        credential_record(account).model_copy(
            update={
                "access_token": "selected-planner-token",
                "expires_at": account.expires_at,
            }
        ),
    )
    manager = OAuthManager(store)
    selected, token = asyncio.run(manager.access_token(db_session, account.id))
    assert selected.id == account.id and token == "selected-planner-token"
    with pytest.raises(ApiError) as missing:
        asyncio.run(manager.access_token(db_session, uuid.uuid4()))
    assert missing.value.code == "CHATGPT_AUTHORIZATION_REQUIRED"


def test_refresh_transport_failure_uses_typed_error(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    account = RuntimeAccount(
        id=uuid.uuid4(),
        issuer="https://auth.openai.com",
        subject="subject",
        client_id="client",
        state=RuntimeAccountState.CONNECTED.value,
        scopes=["chatgpt.tokens.use.direct"],
        active=True,
        expires_at=datetime.now(UTC) - timedelta(minutes=1),
    )
    record = credential_record(account)

    class FailingClient:
        async def __aenter__(self):  # type: ignore[no-untyped-def]
            return self

        async def __aexit__(self, *_args):  # type: ignore[no-untyped-def]
            return None

        async def post(self, *_args, **_kwargs):  # type: ignore[no-untyped-def]
            raise httpx.ConnectError("offline")

    monkeypatch.setattr("daftar_api.oauth.httpx.AsyncClient", lambda **_kwargs: FailingClient())

    with pytest.raises(ApiError) as raised:
        asyncio.run(OAuthManager(MemoryCredentialStore())._refresh(account, record))
    assert raised.value.code == "PROVIDER_TEMPORARY_FAILURE"
    assert account.state == RuntimeAccountState.CONNECTED.value


def test_oauth_consent_denial_and_state_validation() -> None:
    manager = OAuthManager(MemoryCredentialStore())

    async def run() -> tuple[str, str]:
        attempt, _opened = await manager.start(Session(), None, False)
        with pytest.raises(ApiError) as denied:
            await manager.complete(
                Session(),
                state=attempt.state,
                code=None,
                issued_client_id=None,
                error="access_denied",
            )
        with pytest.raises(ApiError) as invalid:
            await manager.complete(
                Session(),
                state="not-a-real-state",
                code="code",
                issued_client_id="client",
                error=None,
            )
        return denied.value.code, invalid.value.code

    assert asyncio.run(run()) == ("AUTHORIZATION_DENIED", "OAUTH_STATE_INVALID")


def test_oauth_rejects_missing_plan_scope() -> None:
    class MissingScopeManager(OAuthManager):
        async def _exchange_code(
            self, code: str, client_id: str, attempt: AuthorizationAttempt
        ) -> dict[str, Any]:
            del code, client_id, attempt
            return {
                "id_token": "id-token",
                "access_token": "access-token",
                "refresh_token": "refresh-token",
                "expires_in": 3600,
                "scope": "openid profile",
            }

        async def _validate_id_token(
            self, token: str, client_id: str, nonce: str
        ) -> dict[str, Any]:
            del token, client_id, nonce
            return {"iss": "https://auth.openai.com", "sub": "subject"}

    manager = MissingScopeManager(MemoryCredentialStore())

    async def run() -> str:
        attempt, _opened = await manager.start(Session(), None, False)
        with pytest.raises(ApiError) as raised:
            await manager.complete(
                Session(),
                state=attempt.state,
                code="code",
                issued_client_id="issued-client",
                error=None,
            )
        return raised.value.code

    assert asyncio.run(run()) == "PLAN_USAGE_NOT_AUTHORIZED"


def test_disconnect_revokes_and_deletes_local_credentials(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    account = RuntimeAccount(
        id=uuid.uuid4(),
        issuer="https://auth.openai.com",
        subject="subject",
        client_id="client",
        state=RuntimeAccountState.CONNECTED.value,
        scopes=["chatgpt.tokens.use.direct"],
        active=True,
        expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    store = MemoryCredentialStore()
    store.set(account.id, credential_record(account))

    class FakeResponse:
        def __init__(self, payload: dict[str, str] | None = None) -> None:
            self.payload = payload or {}

        def raise_for_status(self) -> FakeResponse:
            return self

        def json(self) -> dict[str, str]:
            return self.payload

    class RevocationClient:
        async def __aenter__(self):  # type: ignore[no-untyped-def]
            return self

        async def __aexit__(self, *_args):  # type: ignore[no-untyped-def]
            return None

        async def get(self, _url: str) -> FakeResponse:
            return FakeResponse({"revocation_endpoint": "https://auth.openai.com/revoke"})

        async def post(self, _url: str, *, data: dict[str, str]) -> FakeResponse:
            assert data["token"] == "refresh-token"
            return FakeResponse()

    monkeypatch.setattr("daftar_api.oauth.httpx.AsyncClient", lambda **_kwargs: RevocationClient())
    revoked = asyncio.run(OAuthManager(store).disconnect(Session(), account))
    assert revoked is True
    assert store.get(account.id) is None
    assert account.active is False
    assert account.state == RuntimeAccountState.DISCONNECTED.value
