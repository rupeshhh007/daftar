from __future__ import annotations

import asyncio
import base64
import hashlib
import os
import secrets
import uuid
import webbrowser
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Protocol
from urllib.parse import urlencode

import httpx
import jwt
import keyring
from keyring.errors import KeyringError
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from daftar_api.config import get_settings
from daftar_api.domain import RuntimeAccountState
from daftar_api.errors import ApiError
from daftar_api.models import RuntimeAccount

AUTHORIZE_URL = "https://auth.openai.com/api/accounts/authorize"
TOKEN_URL = "https://auth.openai.com/api/accounts/oauth/token"
DISCOVERY_URL = "https://auth.openai.com/.well-known/openid-configuration"
RESOURCE = "https://api.openai.com/v1"
REQUIRED_SCOPE = "chatgpt.tokens.use.direct"
SCOPES = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"
KEYRING_SERVICE = "dev.daftar.chatgpt-plan"
AGENT_NAME = "Daftar"
MAX_AUTHORIZATION_ATTEMPTS = 32


class CredentialRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    issuer: str
    subject: str
    client_id: str
    ext_agent_host_id: str
    id_token: str
    access_token: str
    refresh_token: str
    token_type: str = "Bearer"
    expires_at: datetime
    scopes: list[str]


class CredentialStore(Protocol):
    def get(self, account_id: uuid.UUID) -> CredentialRecord | None: ...

    def set(self, account_id: uuid.UUID, record: CredentialRecord) -> None: ...

    def delete(self, account_id: uuid.UUID) -> None: ...


class KeyringCredentialStore:
    def get(self, account_id: uuid.UUID) -> CredentialRecord | None:
        try:
            value = keyring.get_password(KEYRING_SERVICE, str(account_id))
        except KeyringError as exc:
            raise ApiError(
                503,
                "SECURE_STORAGE_UNAVAILABLE",
                "The operating-system credential store is unavailable",
            ) from exc
        return CredentialRecord.model_validate_json(value) if value else None

    def set(self, account_id: uuid.UUID, record: CredentialRecord) -> None:
        try:
            keyring.set_password(KEYRING_SERVICE, str(account_id), record.model_dump_json())
        except KeyringError as exc:
            raise ApiError(
                503,
                "SECURE_STORAGE_UNAVAILABLE",
                "The operating-system credential store is unavailable",
            ) from exc

    def delete(self, account_id: uuid.UUID) -> None:
        try:
            keyring.delete_password(KEYRING_SERVICE, str(account_id))
        except keyring.errors.PasswordDeleteError:
            return
        except KeyringError as exc:
            raise ApiError(
                503,
                "SECURE_STORAGE_UNAVAILABLE",
                "The operating-system credential store is unavailable",
            ) from exc


@dataclass(frozen=True)
class AuthorizationAttempt:
    id: uuid.UUID
    state: str
    nonce: str
    code_verifier: str
    redirect_uri: str
    account_id: uuid.UUID | None
    expected_client_id: str | None
    expires_at: datetime


def _host_id_path() -> Path:
    return get_settings().runtime_data_dir / "host-id"


def load_or_create_host_id() -> str:
    path = _host_id_path()
    if path.exists():
        value = path.read_text(encoding="utf-8").strip()
        if value.startswith("urn:uuid:"):
            uuid.UUID(value.removeprefix("urn:uuid:"))
            return value
        raise ApiError(500, "HOST_ID_INVALID", "Persisted runtime host identity is invalid")
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    value = f"urn:uuid:{uuid.uuid4()}"
    try:
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return load_or_create_host_id()
    with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
        stream.write(value)
    return value


class OAuthManager:
    def __init__(self, store: CredentialStore | None = None) -> None:
        if store is not None:
            self.store = store
        elif get_settings().runtime_credential_backend == "encrypted_database":
            from daftar_api.provider_credentials import EncryptedDatabaseCredentialStore

            key = get_settings().runtime_provider_token_key
            if key is None:
                raise ApiError(
                    503, "SECURE_STORAGE_UNAVAILABLE", "Configure the provider vault key"
                )
            self.store = EncryptedDatabaseCredentialStore(key.get_secret_value())
        else:
            self.store = KeyringCredentialStore()
        self._attempts: dict[str, AuthorizationAttempt] = {}
        self._attempt_lock = asyncio.Lock()
        self._refresh_locks: dict[uuid.UUID, asyncio.Lock] = {}

    async def start(
        self, db: Session, account_id: uuid.UUID | None, open_system_browser: bool
    ) -> tuple[AuthorizationAttempt, bool]:
        account = db.get(RuntimeAccount, account_id) if account_id else None
        if account_id and account is None:
            raise ApiError(404, "RUNTIME_ACCOUNT_NOT_FOUND", "Runtime account was not found")
        credential = self.store.get(account.id) if account else None
        if account and credential is None:
            raise ApiError(409, "REAUTHENTICATION_REQUIRED", "Saved credentials are unavailable")

        verifier = secrets.token_urlsafe(64)
        challenge = (
            base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
            .rstrip(b"=")
            .decode()
        )
        attempt = AuthorizationAttempt(
            id=uuid.uuid4(),
            state=secrets.token_urlsafe(32),
            nonce=secrets.token_urlsafe(32),
            code_verifier=verifier,
            redirect_uri=get_settings().runtime_oauth_callback_url,
            account_id=account.id if account else None,
            expected_client_id=account.client_id if account else None,
            expires_at=datetime.now(UTC) + timedelta(minutes=10),
        )
        params = {
            "client_id": account.client_id if account else "dynamic_agent_client",
            "ext_agent_host_id": load_or_create_host_id(),
            "response_type": "code",
            "redirect_uri": attempt.redirect_uri,
            "scope": SCOPES,
            "resource": RESOURCE,
            "state": attempt.state,
            "nonce": attempt.nonce,
            "code_challenge_method": "S256",
            "code_challenge": challenge,
        }
        if account is None:
            params["agent_name_hint"] = AGENT_NAME
        elif credential:
            params["id_token_hint"] = credential.id_token
            if account.email:
                params["login_hint"] = account.email
        async with self._attempt_lock:
            self._prune_attempts()
            if len(self._attempts) >= MAX_AUTHORIZATION_ATTEMPTS:
                raise ApiError(
                    429,
                    "AUTHORIZATION_ATTEMPT_LIMIT",
                    "Too many authorization attempts are already pending",
                )
            self._attempts[attempt.state] = attempt
        opened = (
            webbrowser.open(f"{AUTHORIZE_URL}?{urlencode(params)}")
            if open_system_browser
            else False
        )
        return attempt, opened

    async def complete(
        self,
        db: Session,
        *,
        state: str,
        code: str | None,
        issued_client_id: str | None,
        error: str | None,
    ) -> RuntimeAccount:
        async with self._attempt_lock:
            attempt = self._attempts.pop(state, None)
        if attempt is None or attempt.expires_at <= datetime.now(UTC):
            raise ApiError(400, "OAUTH_STATE_INVALID", "Authorization state is invalid or expired")
        if error:
            code_name = (
                "AUTHORIZATION_DENIED" if error == "access_denied" else "AUTHORIZATION_FAILED"
            )
            raise ApiError(400, code_name, "ChatGPT authorization did not complete")
        if not code:
            raise ApiError(400, "AUTHORIZATION_CODE_MISSING", "Authorization code was not returned")

        if attempt.expected_client_id:
            if issued_client_id and issued_client_id != attempt.expected_client_id:
                raise ApiError(400, "OAUTH_CLIENT_MISMATCH", "Authorization client did not match")
            client_id = attempt.expected_client_id
        else:
            if not issued_client_id or issued_client_id == "dynamic_agent_client":
                raise ApiError(
                    400,
                    "OAUTH_REGISTRATION_INCOMPLETE",
                    "Dynamic registration did not return a client",
                )
            client_id = issued_client_id

        token_payload = await self._exchange_code(code, client_id, attempt)
        claims = await self._validate_id_token(
            str(token_payload["id_token"]), client_id, attempt.nonce
        )
        scopes = str(token_payload.get("scope", "")).split()
        if REQUIRED_SCOPE not in scopes:
            raise ApiError(
                403, "PLAN_USAGE_NOT_AUTHORIZED", "ChatGPT plan usage was not authorized"
            )
        subject = str(claims["sub"])
        if attempt.account_id:
            account = db.get(RuntimeAccount, attempt.account_id)
            if account is None or account.subject != subject:
                raise ApiError(400, "OAUTH_IDENTITY_MISMATCH", "Authorized identity did not match")
        else:
            account = db.scalar(
                select(RuntimeAccount).where(
                    RuntimeAccount.issuer == str(claims["iss"]),
                    RuntimeAccount.subject == subject,
                    RuntimeAccount.client_id == client_id,
                )
            )
            if account is None:
                account = RuntimeAccount(
                    issuer=str(claims["iss"]),
                    subject=subject,
                    client_id=client_id,
                    email=claims.get("email"),
                    display_name=claims.get("name"),
                    state=RuntimeAccountState.CONNECTED.value,
                    scopes=scopes,
                    active=True,
                    expires_at=datetime.now(UTC),
                )
                db.add(account)
                db.flush()
        expires_at = datetime.now(UTC) + timedelta(seconds=int(token_payload["expires_in"]))
        db.execute(update(RuntimeAccount).values(active=False))
        account.email = claims.get("email")
        account.display_name = claims.get("name")
        account.state = RuntimeAccountState.CONNECTED.value
        account.scopes = scopes
        account.active = True
        account.expires_at = expires_at
        record = CredentialRecord(
            issuer=str(claims["iss"]),
            subject=subject,
            client_id=client_id,
            ext_agent_host_id=load_or_create_host_id(),
            id_token=str(token_payload["id_token"]),
            access_token=str(token_payload["access_token"]),
            refresh_token=str(token_payload["refresh_token"]),
            token_type=str(token_payload.get("token_type", "Bearer")),
            expires_at=expires_at,
            scopes=scopes,
        )
        self.store.set(account.id, record)
        return account

    async def access_token(
        self, db: Session, account_id: uuid.UUID | None = None
    ) -> tuple[RuntimeAccount, str]:
        # Serialize refreshes across the local API and planning worker, not just coroutines.
        query = select(RuntimeAccount).where(
            RuntimeAccount.id == account_id if account_id else RuntimeAccount.active.is_(True)
        )
        try:
            account = db.scalar(
                query.with_for_update(nowait=True).execution_options(populate_existing=True)
            )
        except OperationalError as exc:
            if getattr(exc.orig, "sqlstate", None) == "55P03":
                raise ApiError(
                    503, "CHATGPT_TOKEN_BUSY", "ChatGPT authorization is refreshing; retry shortly"
                ) from None
            raise
        if account is None or account.state != RuntimeAccountState.CONNECTED.value:
            raise ApiError(
                401, "CHATGPT_AUTHORIZATION_REQUIRED", "Connect an eligible ChatGPT account"
            )
        record = self.store.get(account.id)
        if record is None:
            account.state = RuntimeAccountState.REAUTH_REQUIRED.value
            db.commit()
            raise ApiError(
                401, "REAUTHENTICATION_REQUIRED", "ChatGPT authorization must be renewed"
            )
        if record.expires_at > datetime.now(UTC) + timedelta(seconds=60):
            return account, record.access_token
        lock = self._refresh_locks.setdefault(account.id, asyncio.Lock())
        async with lock:
            latest = self.store.get(account.id)
            if latest is None:
                account.state = RuntimeAccountState.REAUTH_REQUIRED.value
                db.commit()
                raise ApiError(
                    401, "REAUTHENTICATION_REQUIRED", "ChatGPT authorization must be renewed"
                )
            if latest.expires_at > datetime.now(UTC) + timedelta(seconds=60):
                return account, latest.access_token
            try:
                refreshed = await self._refresh(account, latest)
            except ApiError:
                db.commit()
                raise
            self.store.set(account.id, refreshed)
            account.expires_at = refreshed.expires_at
            account.scopes = refreshed.scopes
            account.state = RuntimeAccountState.CONNECTED.value
            return account, refreshed.access_token

    async def disconnect(self, db: Session, account: RuntimeAccount) -> bool:
        record = self.store.get(account.id)
        revoked = True
        if record:
            try:
                async with httpx.AsyncClient(timeout=15) as client:
                    discovery = (await client.get(DISCOVERY_URL)).raise_for_status().json()
                    response = await client.post(
                        discovery["revocation_endpoint"],
                        data={
                            "token": record.refresh_token,
                            "token_type_hint": "refresh_token",
                            "client_id": record.client_id,
                        },
                    )
                    response.raise_for_status()
            except (httpx.HTTPError, KeyError):
                revoked = False
        self.store.delete(account.id)
        account.active = False
        account.state = RuntimeAccountState.DISCONNECTED.value
        return revoked

    async def _exchange_code(
        self, code: str, client_id: str, attempt: AuthorizationAttempt
    ) -> dict[str, Any]:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                TOKEN_URL,
                data={
                    "grant_type": "authorization_code",
                    "client_id": client_id,
                    "code": code,
                    "code_verifier": attempt.code_verifier,
                    "redirect_uri": attempt.redirect_uri,
                    "resource": RESOURCE,
                },
            )
        if response.status_code >= 400:
            raise ApiError(
                401, "AUTHORIZATION_EXCHANGE_FAILED", "Authorization code exchange failed"
            )
        return dict(response.json())

    async def _validate_id_token(self, token: str, client_id: str, nonce: str) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=15) as client:
                discovery = (await client.get(DISCOVERY_URL)).raise_for_status().json()
                jwks = (await client.get(discovery["jwks_uri"])).raise_for_status().json()
            key_set = jwt.PyJWKSet.from_dict(jwks)
            kid = jwt.get_unverified_header(token).get("kid")
            signing_key = next(item.key for item in key_set.keys if item.key_id == kid)
            claims = jwt.decode(
                token,
                signing_key,
                algorithms=["RS256", "ES256"],
                audience=client_id,
                issuer=discovery["issuer"],
                options={"require": ["exp", "iss", "sub", "aud"]},
            )
        except (httpx.HTTPError, KeyError, StopIteration, jwt.PyJWTError) as exc:
            raise ApiError(
                401, "IDENTITY_TOKEN_INVALID", "Identity token validation failed"
            ) from exc
        if not secrets.compare_digest(str(claims.get("nonce", "")), nonce):
            raise ApiError(401, "IDENTITY_TOKEN_INVALID", "Identity token nonce did not match")
        return dict(claims)

    async def _refresh(self, account: RuntimeAccount, record: CredentialRecord) -> CredentialRecord:
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                response = await client.post(
                    TOKEN_URL,
                    data={
                        "grant_type": "refresh_token",
                        "client_id": record.client_id,
                        "refresh_token": record.refresh_token,
                        "resource": RESOURCE,
                    },
                )
        except httpx.HTTPError as exc:
            raise ApiError(
                503,
                "PROVIDER_TEMPORARY_FAILURE",
                "ChatGPT session refresh is temporarily unavailable",
            ) from exc
        if response.status_code >= 400:
            account.state = RuntimeAccountState.REAUTH_REQUIRED.value
            raise ApiError(
                401, "REAUTHENTICATION_REQUIRED", "ChatGPT session could not be refreshed"
            )
        try:
            data = response.json()
            expires_in = int(data["expires_in"])
            access_token = str(data["access_token"])
        except (KeyError, TypeError, ValueError) as exc:
            raise ApiError(
                502,
                "PROVIDER_PROTOCOL_ERROR",
                "ChatGPT session refresh returned an invalid response",
            ) from exc
        scopes = str(data.get("scope", " ".join(record.scopes))).split()
        if REQUIRED_SCOPE not in scopes:
            account.state = RuntimeAccountState.REAUTH_REQUIRED.value
            raise ApiError(
                403, "PLAN_USAGE_NOT_AUTHORIZED", "ChatGPT plan usage is no longer authorized"
            )
        return record.model_copy(
            update={
                "access_token": access_token,
                "refresh_token": str(data.get("refresh_token", record.refresh_token)),
                "id_token": str(data.get("id_token", record.id_token)),
                "expires_at": datetime.now(UTC) + timedelta(seconds=expires_in),
                "scopes": scopes,
            }
        )

    def _prune_attempts(self) -> None:
        now = datetime.now(UTC)
        self._attempts = {
            key: value for key, value in self._attempts.items() if value.expires_at > now
        }


oauth_manager = OAuthManager()
