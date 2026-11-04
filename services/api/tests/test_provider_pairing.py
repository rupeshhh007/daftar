from __future__ import annotations

import asyncio
import json
import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import jwt
import pytest
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives.asymmetric import rsa
from daftar_api import provider_pairing
from daftar_api.chat_runtime import ResponsesChatProvider
from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.models import (
    ProviderConnection,
    ProviderCredentialBlob,
    ProviderHostIdentity,
    ProviderImportAttempt,
    RuntimeAccount,
)
from daftar_api.oauth import REQUIRED_SCOPE, CredentialRecord, oauth_manager
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from test_team import team_clients as team_clients
from test_team import workspace


@pytest.fixture
def cloud_team(
    team_clients: tuple[TestClient, TestClient, TestClient], monkeypatch: pytest.MonkeyPatch
) -> Generator[tuple[TestClient, TestClient, TestClient, str], None, None]:
    monkeypatch.setenv("DAFTAR_RUNTIME_CREDENTIAL_BACKEND", "encrypted_database")
    monkeypatch.setenv("DAFTAR_RUNTIME_PROVIDER_TOKEN_KEY", Fernet.generate_key().decode())
    get_settings.cache_clear()
    owner, member, outsider = team_clients
    wid = workspace(owner)
    invitation = owner.post(
        f"/api/v1/workspaces/{wid}/invitations", json={"email": "member@example.com"}
    ).json()
    member.post("/api/v1/invitations/accept", json={"token": invitation["token"]})

    async def verify(record: CredentialRecord, model: str) -> dict[str, Any]:
        return {
            "sub": record.subject,
            "iss": record.issuer,
            "email": "provider@example.com",
            "name": "Fixture account",
        }

    monkeypatch.setattr(provider_pairing, "verify_record", verify)
    try:
        yield owner, member, outsider, wid
    finally:
        with SessionLocal() as db, db.begin():
            ids = list(
                db.scalars(
                    select(ProviderConnection.id).where(
                        ProviderConnection.workspace_id == uuid.UUID(wid),
                        ProviderConnection.provider_id == "chatgpt_plan",
                    )
                )
            )
            db.execute(
                delete(ProviderImportAttempt).where(
                    ProviderImportAttempt.workspace_id == uuid.UUID(wid)
                )
            )
            db.execute(delete(ProviderConnection).where(ProviderConnection.id.in_(ids)))
            db.execute(
                delete(ProviderCredentialBlob).where(ProviderCredentialBlob.account_id.in_(ids))
            )
            db.execute(delete(RuntimeAccount).where(RuntimeAccount.id.in_(ids)))
        get_settings.cache_clear()


def payload(code: str) -> dict[str, Any]:
    return {
        "code": code,
        "model": "fixture-model",
        "credential": {
            "issuer": "https://auth.openai.com",
            "subject": "fixture-" + uuid.uuid4().hex,
            "client_id": "oaiapp_fixture",
            "ext_agent_host_id": "urn:uuid:" + str(uuid.uuid4()),
            "id_token": "fixture-id-token",
            "access_token": "fixture-access-secret",
            "refresh_token": "fixture-refresh-secret",
            "expires_at": (datetime.now(UTC) + timedelta(hours=1)).isoformat(),
            "scopes": [REQUIRED_SCOPE],
        },
    }


def pair(owner: TestClient, wid: str) -> str:
    response = owner.post(f"/api/v1/workspaces/{wid}/provider-pairing")
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    return str(response.json()["code"])


def test_pairing_owner_only_hashed_expiring_and_session_bound(
    cloud_team: tuple[TestClient, TestClient, TestClient, str],
) -> None:
    owner, member, outsider, wid = cloud_team
    url = f"/api/v1/workspaces/{wid}/provider-pairing"
    assert member.post(url).status_code == 403
    assert outsider.post(url).status_code == 404
    code = pair(owner, wid)
    response = owner.post("/api/v1/provider-pairing/inspect", json={"code": code})
    assert response.status_code == 200
    assert response.json()["workspace_id"] == wid
    host_id = response.json()["host_id"]
    with SessionLocal() as db:
        row = db.scalar(
            select(ProviderImportAttempt).where(
                ProviderImportAttempt.workspace_id == uuid.UUID(wid)
            )
        )
        assert row and row.token_hash != code and row.account_id is None
    next_code = pair(owner, wid)
    assert owner.post("/api/v1/provider-pairing/inspect", json={"code": code}).status_code == 404
    assert (
        owner.post("/api/v1/provider-pairing/inspect", json={"code": next_code}).json()["host_id"]
        == host_id
    )
    owner.post("/api/v1/auth/logout")
    assert (
        outsider.post("/api/v1/provider-pairing/inspect", json={"code": next_code}).status_code
        == 404
    )


def test_import_is_encrypted_idempotent_and_bound_to_the_destination_host(
    cloud_team: tuple[TestClient, TestClient, TestClient, str],
) -> None:
    owner, member, _, wid = cloud_team
    code = pair(owner, wid)
    body = payload(code)
    first = owner.post("/api/v1/provider-pairing/import", json=body)
    assert first.status_code == 200, first.text
    assert "secret" not in first.text and "token" not in first.text
    assert owner.post("/api/v1/provider-pairing/import", json=body).json() == first.json()
    changed = {**body, "model": "other"}
    assert owner.post("/api/v1/provider-pairing/import", json=changed).status_code == 409
    aid = uuid.UUID(first.json()["account_id"])
    with SessionLocal() as db:
        blob = db.get(ProviderCredentialBlob, aid)
        assert blob and "fixture-access-secret" not in blob.ciphertext
        account = db.get(RuntimeAccount, aid)
        assert account and account.active is False
        host = db.get(ProviderHostIdentity, "default")
        saved = provider_pairing.vault().get(aid)
        assert saved and host and saved.ext_agent_host_id == host.host_id
        assert saved.ext_agent_host_id != body["credential"]["ext_agent_host_id"]
    catalog = owner.get(f"/api/v1/workspaces/{wid}/agent-providers").json()
    assert catalog["hosted_connection_available"]
    assert any(row["account_id"] == str(aid) for row in catalog["accounts"])
    assert member.get(f"/api/v1/workspaces/{wid}/agent-providers").status_code == 403


def test_pairing_refuses_expiry_and_failed_provider_checks(
    cloud_team: tuple[TestClient, TestClient, TestClient, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    owner, _, _, wid = cloud_team
    code = pair(owner, wid)
    with SessionLocal() as db, db.begin():
        row = db.scalar(
            select(ProviderImportAttempt).where(
                ProviderImportAttempt.workspace_id == uuid.UUID(wid)
            )
        )
        assert row
        row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    assert owner.post("/api/v1/provider-pairing/import", json=payload(code)).status_code == 404
    code = pair(owner, wid)

    async def fail(_record: CredentialRecord, _model: str) -> dict[str, Any]:
        raise ApiError(401, "PROVIDER_TRANSFER_INVALID", "Fixture rejected")

    monkeypatch.setattr(provider_pairing, "verify_record", fail)
    assert owner.post("/api/v1/provider-pairing/import", json=payload(code)).status_code == 401
    with SessionLocal() as db:
        assert (
            db.scalar(
                select(ProviderConnection).where(ProviderConnection.workspace_id == uuid.UUID(wid))
            )
            is None
        )


def test_disconnect_requires_owner_and_invalidates_old_pair_replay(
    cloud_team: tuple[TestClient, TestClient, TestClient, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    owner, member, outsider, wid = cloud_team
    code = pair(owner, wid)
    body = payload(code)
    aid = owner.post("/api/v1/provider-pairing/import", json=body).json()["account_id"]

    async def disconnect(_db: Any, account: RuntimeAccount) -> bool:
        provider_pairing.vault().delete(account.id)
        account.state = "DISCONNECTED"
        return True

    monkeypatch.setattr(oauth_manager, "disconnect", disconnect)
    url = f"/api/v1/workspaces/{wid}/provider-accounts/{aid}"
    assert member.delete(url).status_code == 403
    assert outsider.delete(url).status_code == 404
    assert owner.delete(url).status_code == 204
    assert provider_pairing.vault().get(uuid.UUID(aid)) is None
    assert owner.post("/api/v1/provider-pairing/import", json=body).status_code == 409
    assert owner.get(f"/api/v1/workspaces/{wid}/agent-providers").json()["accounts"] == []


def test_pairing_limits_secret_bodies_before_validation(
    cloud_team: tuple[TestClient, TestClient, TestClient, str],
) -> None:
    owner, _, _, _ = cloud_team
    for path in ("import", "inspect"):
        response = owner.post(
            f"/api/v1/provider-pairing/{path}",
            content=b"sensitive-fixture" * 5000,
            headers={"content-type": "application/json"},
        )
        assert response.status_code == 413
        assert response.json()["error"]["code"] == "PAIRING_PAYLOAD_TOO_LARGE"
        assert "sensitive-fixture" not in response.text
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["x-request-id"]


def test_vault_import_rolls_back_with_its_workspace_binding(
    cloud_team: tuple[TestClient, TestClient, TestClient, str],
) -> None:
    aid = uuid.uuid4()
    record = CredentialRecord.model_validate(payload("unused")["credential"])
    with SessionLocal() as db, pytest.raises(RuntimeError), db.begin():
        provider_pairing.vault().set_in_transaction(db, aid, record)
        raise RuntimeError("Fixture transaction aborted")
    assert provider_pairing.vault().get(aid) is None


def test_transfer_checks_signed_identity_and_live_model_access(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(key.public_key()))
    public["kid"] = "fixture-signing-key"
    claims = {
        "iss": "https://auth.openai.com",
        "sub": "fixture-subject",
        "aud": "oaiapp_fixture",
        "exp": int(datetime.now(UTC).timestamp()) - 60,
    }
    record = CredentialRecord.model_validate(payload("unused")["credential"])
    record.subject = "fixture-subject"
    record.id_token = jwt.encode(claims, key, algorithm="RS256", headers={"kid": public["kid"]})
    requests: list[str] = []

    def transport(request: httpx.Request) -> httpx.Response:
        requests.append(str(request.url))
        return httpx.Response(200, json={"keys": [public]})

    original = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kwargs: original(**kwargs, transport=httpx.MockTransport(transport)),
    )
    tokens: list[str] = []

    async def models(_self: Any, token: str) -> list[dict[str, str]]:
        tokens.append(token)
        return [{"slug": "fixture-model", "display_name": "Fixture"}]

    monkeypatch.setattr(ResponsesChatProvider, "list_models", models)
    # A retained expired ID token is signed metadata; live provider access is checked separately.
    result = asyncio.run(provider_pairing.verify_record(record, "fixture-model"))
    assert result["sub"] == record.subject
    assert requests == ["https://auth.openai.com/.well-known/jwks.json"]
    assert tokens == [record.access_token]
    with pytest.raises(ApiError) as missing_model:
        asyncio.run(provider_pairing.verify_record(record, "unavailable-model"))
    assert missing_model.value.code == "PROVIDER_MODEL_UNAVAILABLE"
    tokens.clear()
    changes: list[dict[str, Any]] = [
        {"subject": "other-person"},
        {"client_id": "other-client"},
        {"issuer": "https://untrusted.invalid"},
        {"scopes": []},
        {"expires_at": datetime.now(UTC) - timedelta(seconds=1)},
        {"id_token": jwt.encode({**claims, "sub": "forged"}, "fixture" * 8, algorithm="HS256")},
    ]
    for changed in changes:
        with pytest.raises(ApiError) as rejected:
            asyncio.run(
                provider_pairing.verify_record(record.model_copy(update=changed), "fixture-model")
            )
        assert rejected.value.status_code == 401
    assert tokens == []


def test_concurrent_import_returns_busy_instead_of_overwriting_credentials(
    cloud_team: tuple[TestClient, TestClient, TestClient, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    import threading
    from concurrent.futures import ThreadPoolExecutor

    owner, _, _, wid = cloud_team
    entered, release = threading.Event(), threading.Event()
    original = provider_pairing.verify_record

    async def waiting(record: CredentialRecord, model: str) -> dict[str, Any]:
        entered.set()
        assert await asyncio.to_thread(release.wait, 10)
        return await original(record, model)

    monkeypatch.setattr(provider_pairing, "verify_record", waiting)
    body = payload(pair(owner, wid))
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(owner.post, "/api/v1/provider-pairing/import", json=body)
        try:
            assert entered.wait(5)
            busy = owner.post("/api/v1/provider-pairing/import", json=body)
            assert busy.status_code == 503
            assert busy.json()["error"]["code"] == "PAIRING_BUSY"
        finally:
            release.set()
        result = pending.result(timeout=10)
    assert result.status_code == 200, result.text
    assert owner.post("/api/v1/provider-pairing/import", json=body).json() == result.json()
