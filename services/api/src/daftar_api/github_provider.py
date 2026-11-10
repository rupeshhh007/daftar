from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from cryptography.fernet import Fernet, InvalidToken

from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.models import GitHubConnection


def configured() -> bool:
    return get_settings().github_app_id is not None


def cipher() -> Fernet:
    key = get_settings().github_token_key
    if key is None:
        raise ApiError(503, "GITHUB_NOT_CONFIGURED", "GitHub repository access is not configured")
    return Fernet(key.get_secret_value().encode())


def encrypt(value: str) -> str:
    return cipher().encrypt(value.encode()).decode()


def decrypt(value: str) -> str:
    try:
        return cipher().decrypt(value.encode()).decode()
    except (InvalidToken, ValueError):
        raise ApiError(
            503, "GITHUB_KEY_UNAVAILABLE", "GitHub connection needs administrator attention"
        ) from None


def request(path: str, token: str, params: dict[str, str | int] | None = None) -> Any:
    """Fixed API origin, no redirects/download URLs, bounded decoded response body."""
    try:
        with (
            httpx.Client(timeout=20, follow_redirects=False) as client,
            client.stream(
                "GET",
                f"https://api.github.com{path}",
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/vnd.github+json",
                    "X-GitHub-Api-Version": "2026-03-10",
                },
                params=params,
            ) as response,
        ):
            status = response.status_code
            if status == 401:
                raise ApiError(409, "GITHUB_RECONNECT", "Reconnect GitHub to continue")
            if status in {403, 429}:
                if response.headers.get("x-ratelimit-remaining") == "0" or status == 429:
                    raise ApiError(
                        429,
                        "GITHUB_RATE_LIMIT",
                        "GitHub request limit reached. Try again later",
                        retry_after=60,
                    )
                raise ApiError(
                    403,
                    "GITHUB_PERMISSION",
                    "GitHub access is unavailable. Check selected repositories and permissions",
                )
            if status in {301, 302, 307, 308, 404}:
                raise ApiError(
                    404,
                    "GITHUB_RESOURCE_UNAVAILABLE",
                    "Repository or revision is unavailable. Check its name and GitHub access",
                )
            if not response.is_success:
                raise ApiError(502, "GITHUB_UNAVAILABLE", "GitHub could not complete this request")
            body = bytearray()
            for chunk in response.iter_bytes():
                body.extend(chunk)
                if len(body) > 4_000_000:
                    raise ApiError(
                        413,
                        "GITHUB_RESPONSE_TOO_LARGE",
                        "This GitHub response is too large to display",
                    )
            return json.loads(body)
    except (httpx.HTTPError, ValueError):
        raise ApiError(
            502, "GITHUB_UNAVAILABLE", "GitHub could not complete this request"
        ) from None


def exchange(payload: dict[str, str]) -> dict[str, Any]:
    settings = get_settings()
    if not configured() or not settings.github_client_secret:
        raise ApiError(503, "GITHUB_NOT_CONFIGURED", "GitHub repository access is not configured")
    try:
        with httpx.Client(timeout=20, follow_redirects=False) as client:
            response = client.post(
                "https://github.com/login/oauth/access_token",
                headers={"Accept": "application/json"},
                data={
                    "client_id": settings.github_client_id,
                    "client_secret": settings.github_client_secret.get_secret_value(),
                    **payload,
                },
            )
        body = response.json()
        if (
            not response.is_success
            or not isinstance(body, dict)
            or not isinstance(body.get("access_token"), str)
            or not body["access_token"]
        ):
            raise ApiError(409, "GITHUB_RECONNECT", "GitHub authorization failed. Connect again")
        # An OAuth App token is broader than our installation-scoped GitHub App contract.
        if body.get("scope") not in {None, "", "offline_access"}:
            raise ApiError(409, "GITHUB_WRONG_APP", "Configure a GitHub App for repository access")
        return body
    except (httpx.HTTPError, ValueError):
        raise ApiError(
            502, "GITHUB_UNAVAILABLE", "GitHub authorization is temporarily unavailable"
        ) from None


def store_tokens(connection: GitHubConnection, body: dict[str, Any]) -> None:
    now = datetime.now(UTC)
    access = body.get("access_token")
    refresh = body.get("refresh_token")
    expires = body.get("expires_in")
    refresh_expires = body.get("refresh_token_expires_in")
    if (
        not isinstance(access, str)
        or not access
        or len(access) > 4096
        or (
            refresh is not None
            and (not isinstance(refresh, str) or not refresh or len(refresh) > 4096)
        )
        or (expires is not None and (type(expires) is not int or not 0 < expires <= 86400))
        or (
            refresh_expires is not None
            and (type(refresh_expires) is not int or not 0 < refresh_expires <= 366 * 86400)
        )
    ):
        raise ApiError(
            502, "GITHUB_UNAVAILABLE", "GitHub returned an invalid authorization response"
        )
    if expires is None or refresh is None:
        raise ApiError(502, "GITHUB_UNAVAILABLE", "GitHub did not return renewable authorization")
    connection.access_ciphertext = encrypt(access)
    connection.refresh_ciphertext = encrypt(refresh) if refresh else None
    connection.expires_at = now + timedelta(seconds=expires) if expires else None
    connection.refresh_expires_at = (
        now + timedelta(seconds=refresh_expires) if refresh_expires else None
    )


def workspace_token(workspace_id: uuid.UUID) -> str:
    # Sync routes run in the thread pool; row locks never block the ASGI event loop.
    failure: ApiError | None = None
    token = ""
    with SessionLocal() as db, db.begin():
        connection = db.get(GitHubConnection, workspace_id, with_for_update=True)
        if connection is None:
            raise ApiError(409, "GITHUB_NOT_CONNECTED", "Connect GitHub to this workspace first")
        now = datetime.now(UTC)
        if connection.expires_at and connection.expires_at <= now + timedelta(seconds=60):
            if not connection.refresh_ciphertext or (
                connection.refresh_expires_at and connection.refresh_expires_at <= now
            ):
                raise ApiError(409, "GITHUB_RECONNECT", "Reconnect GitHub to continue")
            refresh_token = decrypt(connection.refresh_ciphertext)
            try:
                body = exchange(
                    {
                        "grant_type": "refresh_token",
                        "refresh_token": refresh_token,
                    }
                )
                store_tokens(connection, body)
            except ApiError as exc:
                # A rotating refresh token may have been consumed before a timeout.
                # Commit invalidation before raising; never replay an ambiguous refresh.
                connection.refresh_ciphertext = None
                failure = exc
        if failure is None:
            token = decrypt(connection.access_ciphertext)
    if failure:
        raise failure
    return token


def write(
    path: str, token: str, body: dict[str, Any], *, transport: httpx.BaseTransport | None = None
) -> Any:
    """One bounded GitHub write. Never replay ambiguous writes or forward credentials."""
    import re

    if not re.fullmatch(
        r"/repos/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/(git/(trees|commits|refs)|pulls)", path
    ):
        raise ApiError(422, "GITHUB_WRITE_PATH", "Unsupported publication operation")
    try:
        with (
            httpx.Client(timeout=20, follow_redirects=False, transport=transport) as client,
            client.stream(
                "POST",
                "https://api.github.com" + path,
                headers={
                    "Authorization": f"Bearer {token}",
                    "Accept": "application/vnd.github+json",
                    "X-GitHub-Api-Version": "2026-03-10",
                },
                json=body,
            ) as response,
        ):
            if not response.is_success:
                raise ApiError(
                    409,
                    "GITHUB_WRITE_REFUSED",
                    f"GitHub refused publication ({response.status_code}); "
                    "inspect permissions or branch state",
                )
            data = bytearray()
            for chunk in response.iter_bytes():
                data.extend(chunk)
                if len(data) > 4_000_000:
                    raise ValueError
        return json.loads(data)
    except (httpx.HTTPError, ValueError):
        raise ApiError(
            502,
            "GITHUB_WRITE_UNCERTAIN",
            "GitHub's write outcome is unknown. Resume to reconcile the existing branch and PR",
        ) from None
