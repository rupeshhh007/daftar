"""Explicit credential transfer for an owner-controlled self-hosted runtime.

Pairing is not OAuth authentication: the Daftar owner session authorizes the
recipient workspace, signed retained metadata identifies the provider registration,
and a live read-only model lookup verifies its current access token.
"""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

import httpx
import jwt
from fastapi import APIRouter, Request, Response
from pydantic import Field, StringConstraints
from sqlalchemy import delete, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import OperationalError
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from daftar_api.chat_runtime import ResponsesChatProvider
from daftar_api.config import get_settings
from daftar_api.domain import RuntimeAccountState
from daftar_api.errors import ApiError, error_response
from daftar_api.models import (
    ProviderConnection,
    ProviderHostIdentity,
    ProviderImportAttempt,
    RuntimeAccount,
    UserSession,
    Workspace,
)
from daftar_api.oauth import REQUIRED_SCOPE, CredentialRecord, oauth_manager
from daftar_api.provider_credentials import EncryptedDatabaseCredentialStore
from daftar_api.schemas import ApiModel
from daftar_api.team_access import digest, require_member, require_origin
from daftar_api.team_api import CurrentUser, DbSession, rate_limit

router = APIRouter(prefix="/api/v1", tags=["provider-pairing"])
Code = Annotated[str, StringConstraints(min_length=43, max_length=100)]


class PairingBodyLimit:
    """Bound public pairing requests before JSON parsing, including chunked bodies."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"] not in {
            "/api/v1/provider-pairing/import",
            "/api/v1/provider-pairing/inspect",
        }:
            await self.app(scope, receive, send)
            return
        messages: list[Message] = []
        size = 0
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            size += len(message.get("body", b""))
            if size > 65536:
                response = error_response(
                    Request(scope), 413, "PAIRING_PAYLOAD_TOO_LARGE", "Pairing request is too large"
                )
                response.headers["Cache-Control"] = "no-store"
                await response(scope, receive, send)
                return
            messages.append(message)
            if not message.get("more_body", False):
                break

        async def replay() -> Message:
            return messages.pop(0) if messages else await receive()

        await self.app(scope, replay, send)


class PairingCode(ApiModel):
    code: Code = Field(repr=False)


class PairingResponse(ApiModel):
    code: str
    expires_at: datetime


class PairingTarget(ApiModel):
    workspace_id: uuid.UUID
    workspace_name: str
    host_id: str


class ProviderImport(PairingCode):
    credential: CredentialRecord = Field(repr=False)
    model: str = Field(min_length=1, max_length=200)


class ImportedAccount(ApiModel):
    account_id: uuid.UUID
    workspace_id: uuid.UUID
    model: str


def vault() -> EncryptedDatabaseCredentialStore:
    settings = get_settings()
    if (
        settings.runtime_credential_backend != "encrypted_database"
        or settings.runtime_provider_token_key is None
    ):
        raise ApiError(
            503, "CLOUD_VAULT_UNAVAILABLE", "Protected hosted account storage is not configured"
        )
    return EncryptedDatabaseCredentialStore(settings.runtime_provider_token_key.get_secret_value())


def target(
    db: DbSession, code: str, *, lock: bool = False
) -> tuple[ProviderImportAttempt, Workspace]:
    query = select(ProviderImportAttempt).where(ProviderImportAttempt.token_hash == digest(code))
    attempt = db.scalar(query.with_for_update(nowait=True) if lock else query)
    if attempt is None or attempt.expires_at <= datetime.now(UTC):
        raise ApiError(404, "PAIRING_UNAVAILABLE", "The pairing code expired or is unavailable")
    session = db.get(UserSession, attempt.session_hash, populate_existing=True)
    if (
        session is None
        or session.revoked_at is not None
        or session.expires_at <= datetime.now(UTC)
        or session.user_id != attempt.owner_id
    ):
        raise ApiError(404, "PAIRING_UNAVAILABLE", "Sign in and create a fresh pairing code")
    require_member(db, attempt.workspace_id, attempt.owner_id, owner=True)
    workspace = db.get(Workspace, attempt.workspace_id)
    assert workspace is not None
    return attempt, workspace


def host_identity(db: DbSession) -> str:
    db.execute(
        insert(ProviderHostIdentity)
        .values(name="default", host_id=f"urn:uuid:{uuid.uuid4()}")
        .on_conflict_do_nothing()
    )
    row = db.get(ProviderHostIdentity, "default")
    assert row is not None
    return row.host_id


@router.post("/workspaces/{workspace_id}/provider-pairing", response_model=PairingResponse)
def create_pairing(
    workspace_id: uuid.UUID, identity: CurrentUser, db: DbSession, response: Response
) -> PairingResponse:
    vault()
    code = secrets.token_urlsafe(32)
    expires = datetime.now(UTC) + timedelta(minutes=10)
    with db.begin():
        require_member(db, workspace_id, identity.user_id, owner=True)
        db.execute(
            delete(ProviderImportAttempt).where(
                ProviderImportAttempt.expires_at <= datetime.now(UTC)
            )
        )
        db.execute(
            delete(ProviderImportAttempt).where(
                ProviderImportAttempt.workspace_id == workspace_id,
                ProviderImportAttempt.owner_id == identity.user_id,
            )
        )
        host_identity(db)
        db.add(
            ProviderImportAttempt(
                token_hash=digest(code),
                workspace_id=workspace_id,
                owner_id=identity.user_id,
                session_hash=identity.session_hash,
                expires_at=expires,
            )
        )
    response.headers["Cache-Control"] = "no-store"
    return PairingResponse(code=code, expires_at=expires)


@router.post("/provider-pairing/inspect", response_model=PairingTarget)
def inspect_pairing(
    payload: PairingCode, request: Request, db: DbSession, response: Response
) -> PairingTarget:
    vault()
    if request.headers.get("Origin") is not None:
        require_origin(request)
    rate_limit(request, "provider-pairing", "pairing")
    with db.begin():
        _, workspace = target(db, payload.code)
        host_id = host_identity(db)
    response.headers["Cache-Control"] = "no-store"
    return PairingTarget(workspace_id=workspace.id, workspace_name=workspace.name, host_id=host_id)


async def verify_record(record: CredentialRecord, model: str) -> dict[str, Any]:
    if (
        record.issuer != "https://auth.openai.com"
        or record.client_id == "dynamic_agent_client"
        or REQUIRED_SCOPE not in record.scopes
        or record.expires_at.tzinfo is None
        or record.expires_at <= datetime.now(UTC) + timedelta(seconds=30)
    ):
        raise ApiError(
            401,
            "PROVIDER_TRANSFER_INVALID",
            "Renew the selected ChatGPT connection before transferring it",
        )
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            jwks = (
                (await client.get("https://auth.openai.com/.well-known/jwks.json"))
                .raise_for_status()
                .json()
            )
        keys = jwt.PyJWKSet.from_dict(jwks)
        kid = jwt.get_unverified_header(record.id_token).get("kid")
        signing_key = next(item.key for item in keys.keys if item.key_id == kid)
        # An imported retained ID token is metadata, not a new login assertion.
        # Its signature/issuer/audience/subject are checked; access is checked live.
        claims = jwt.decode(
            record.id_token,
            signing_key,
            algorithms=["RS256", "ES256"],
            audience=record.client_id,
            issuer="https://auth.openai.com",
            options={"require": ["exp", "iss", "aud", "sub"], "verify_exp": False},
        )
        if claims["sub"] != record.subject:
            raise ValueError
        models = await ResponsesChatProvider().list_models(record.access_token)
        if model not in {item["slug"] for item in models}:
            raise ApiError(
                422, "PROVIDER_MODEL_UNAVAILABLE", "Choose an available model for this account"
            )
        return dict(claims)
    except ApiError:
        raise
    except (httpx.HTTPError, KeyError, ValueError, TypeError, StopIteration, jwt.PyJWTError):
        raise ApiError(
            401, "PROVIDER_TRANSFER_INVALID", "The provider connection could not be verified"
        ) from None


@router.post("/provider-pairing/import", response_model=ImportedAccount)
async def import_account(
    payload: ProviderImport, request: Request, db: DbSession, response: Response
) -> ImportedAccount:
    store = vault()
    if request.headers.get("Origin") is not None:
        require_origin(request)
    rate_limit(request, "provider-import", "pairing")
    fingerprint = hashlib.sha256(
        (payload.credential.model_dump_json() + "\n" + payload.model).encode()
    ).hexdigest()
    try:
        with db.begin():
            attempt, workspace = target(db, payload.code, lock=True)
            if attempt.account_id:
                if attempt.credential_digest != fingerprint:
                    raise ApiError(409, "PAIRING_ALREADY_USED", "Create a fresh pairing code")
                connection = db.get(ProviderConnection, attempt.account_id)
                account = db.get(RuntimeAccount, attempt.account_id)
                if (
                    connection is None
                    or connection.state != "CONNECTED"
                    or account is None
                    or account.state != "CONNECTED"
                ):
                    raise ApiError(
                        409,
                        "PAIRING_ALREADY_USED",
                        "The account was disconnected; create a fresh pairing code",
                    )
                account_id = attempt.account_id
            else:
                claims = await verify_record(payload.credential, payload.model)
                # Verify logout/expiry again after the remote read-only check.
                target(db, payload.code)
                record = payload.credential
                identity_key = int.from_bytes(
                    hashlib.sha256(
                        f"{record.issuer}\n{record.subject}\n{record.client_id}".encode()
                    ).digest()[:8],
                    "big",
                    signed=True,
                )
                if not db.scalar(
                    text("SELECT pg_try_advisory_xact_lock(:key)"), {"key": identity_key}
                ):
                    raise ApiError(503, "PAIRING_BUSY", "Connection is in progress; retry shortly")
                account = db.scalar(
                    select(RuntimeAccount).where(
                        RuntimeAccount.issuer == record.issuer,
                        RuntimeAccount.subject == record.subject,
                        RuntimeAccount.client_id == record.client_id,
                    )
                )
                if account:
                    connection = db.get(ProviderConnection, account.id)
                    if (
                        connection is None
                        or connection.workspace_id != workspace.id
                        or connection.owner_id != attempt.owner_id
                    ):
                        raise ApiError(
                            409,
                            "PROVIDER_ACCOUNT_CONFLICT",
                            "Use a separate authorized registration for this workspace",
                        )
                else:
                    account = RuntimeAccount(
                        issuer=record.issuer,
                        subject=record.subject,
                        client_id=record.client_id,
                        active=False,
                        scopes=record.scopes,
                        expires_at=record.expires_at,
                    )
                    db.add(account)
                    db.flush()
                account.state, account.scopes, account.expires_at = (
                    RuntimeAccountState.CONNECTED.value,
                    record.scopes,
                    record.expires_at,
                )
                account.email, account.display_name = claims.get("email"), claims.get("name")
                connection = db.get(ProviderConnection, account.id)
                if connection is None:
                    connection = ProviderConnection(
                        id=account.id,
                        workspace_id=workspace.id,
                        owner_id=attempt.owner_id,
                        provider_id="chatgpt_plan",
                    )
                    db.add(connection)
                connection.label = (
                    "ChatGPT" + (f" · {account.display_name}" if account.display_name else "")
                )[:80]
                connection.model, connection.state, connection.verified_at = (
                    payload.model,
                    "CONNECTED",
                    datetime.now(UTC),
                )
                store.set_in_transaction(
                    db,
                    account.id,
                    record.model_copy(update={"ext_agent_host_id": host_identity(db)}),
                )
                attempt.account_id, attempt.credential_digest = account.id, fingerprint
                account_id = account.id
    except OperationalError as error:
        if getattr(error.orig, "sqlstate", None) == "55P03":
            raise ApiError(
                503, "PAIRING_BUSY", "Connection is in progress; retry shortly"
            ) from None
        raise
    response.headers["Cache-Control"] = "no-store"
    return ImportedAccount(account_id=account_id, workspace_id=workspace.id, model=payload.model)


@router.delete("/workspaces/{workspace_id}/provider-accounts/{account_id}", status_code=204)
async def disconnect_account(
    workspace_id: uuid.UUID, account_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> None:
    vault()
    with db.begin():
        require_member(db, workspace_id, identity.user_id, owner=True)
        connection = db.get(ProviderConnection, account_id)
        if (
            connection is None
            or connection.workspace_id != workspace_id
            or connection.owner_id != identity.user_id
            or connection.provider_id != "chatgpt_plan"
        ):
            raise ApiError(404, "PROVIDER_ACCOUNT_UNAVAILABLE", "Account was not found")
        account = db.get(RuntimeAccount, account_id)
        assert account is not None
        await oauth_manager.disconnect(db, account)
        connection.state = "DISCONNECTED"
