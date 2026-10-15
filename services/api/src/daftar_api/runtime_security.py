from __future__ import annotations

import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from threading import Lock

from fastapi import Request

from daftar_api.config import get_settings
from daftar_api.errors import ApiError

RUNTIME_COOKIE = "daftar_runtime_session"
CSRF_HEADER = "X-Daftar-CSRF"
MAX_LOCAL_SESSIONS = 64


@dataclass(frozen=True)
class LocalSession:
    token_hash: str
    csrf_token: str
    expires_at: datetime


class LocalSessionManager:
    """Short-lived browser-to-local-runtime sessions; provider credentials never enter them."""

    def __init__(self) -> None:
        self._sessions: dict[str, LocalSession] = {}
        self._lock = Lock()

    def create(self) -> tuple[str, LocalSession]:
        raw_token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        expires_at = datetime.now(UTC) + timedelta(
            seconds=get_settings().runtime_session_ttl_seconds
        )
        session = LocalSession(
            token_hash=token_hash,
            csrf_token=secrets.token_urlsafe(32),
            expires_at=expires_at,
        )
        with self._lock:
            self._prune_locked()
            while len(self._sessions) >= MAX_LOCAL_SESSIONS:
                self._sessions.pop(next(iter(self._sessions)))
            self._sessions[token_hash] = session
        return raw_token, session

    def validate(self, raw_token: str | None, csrf_token: str | None) -> LocalSession:
        if not raw_token or not csrf_token:
            raise ApiError(401, "LOCAL_SESSION_REQUIRED", "A local runtime session is required")
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        with self._lock:
            self._prune_locked()
            session = self._sessions.get(token_hash)
        if session is None or not hmac.compare_digest(session.csrf_token, csrf_token):
            raise ApiError(403, "CSRF_VALIDATION_FAILED", "Local session validation failed")
        return session

    def validate_cookie(self, raw_token: str | None) -> LocalSession:
        if not raw_token:
            raise ApiError(401, "LOCAL_SESSION_REQUIRED", "A local runtime session is required")
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        with self._lock:
            self._prune_locked()
            session = self._sessions.get(token_hash)
        if session is None:
            raise ApiError(
                401, "LOCAL_SESSION_REQUIRED", "Local runtime session is invalid or expired"
            )
        return session

    def _prune_locked(self) -> None:
        now = datetime.now(UTC)
        expired = [key for key, value in self._sessions.items() if value.expires_at <= now]
        for key in expired:
            self._sessions.pop(key, None)


local_sessions = LocalSessionManager()


def require_trusted_origin(request: Request) -> str:
    origin = request.headers.get("Origin")
    if origin is None or origin not in get_settings().cors_origins:
        raise ApiError(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed")
    return origin


def require_runtime_session(request: Request) -> LocalSession:
    require_trusted_origin(request)
    return local_sessions.validate(
        request.cookies.get(RUNTIME_COOKIE), request.headers.get(CSRF_HEADER)
    )


def require_runtime_read_session(request: Request) -> LocalSession:
    require_trusted_origin(request)
    return local_sessions.validate_cookie(request.cookies.get(RUNTIME_COOKIE))
