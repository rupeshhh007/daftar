from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any

import httpx

from daftar_api.config import get_settings
from daftar_api.errors import ApiError


@dataclass(frozen=True)
class VerifiedUser:
    id: uuid.UUID
    email: str


def require_auth_available() -> None:
    settings = get_settings()
    assert settings.supabase_url and settings.supabase_publishable_key
    error = ApiError(
        503, "AUTH_UNAVAILABLE", "Sign-in is temporarily unavailable. Try again shortly."
    )
    # Retry only the read-only probe, never the login request or token exchange.
    with httpx.Client(timeout=3, follow_redirects=False) as client:
        for attempt in range(2):
            try:
                response = client.get(
                    f"{settings.supabase_url.rstrip('/')}/auth/v1/health",
                    headers={"apikey": settings.supabase_publishable_key.get_secret_value()},
                )
            except httpx.TransportError as exc:
                if attempt:
                    raise error from exc
                continue
            except httpx.HTTPError as exc:
                raise error from exc
            if response.is_success:
                return
            if response.status_code not in {502, 503, 504}:
                break
    raise error


async def auth_request(
    path: str, payload: dict[str, object], *, params: dict[str, str] | None = None
) -> dict[str, Any]:
    settings = get_settings()
    if settings.deployment_mode != "hosted" or not settings.supabase_publishable_key:
        raise ApiError(503, "AUTH_NOT_CONFIGURED", "Team sign-in is not configured")
    try:
        async with httpx.AsyncClient(timeout=15, follow_redirects=False) as client:
            response = await client.post(
                f"{str(settings.supabase_url).rstrip('/')}/auth/v1/{path}",
                headers={"apikey": settings.supabase_publishable_key.get_secret_value()},
                json=payload,
                params=params,
            )
    except httpx.HTTPError as exc:
        raise ApiError(503, "AUTH_UNAVAILABLE", "Sign-in is temporarily unavailable") from exc
    if response.status_code == 429:
        try:
            error_body = response.json()
        except ValueError:
            error_body = {}
        provider_code = response.headers.get("x-sb-error-code") or (
            error_body.get("error_code", error_body.get("code"))
            if isinstance(error_body, dict)
            else None
        )
        email_limit = provider_code == "over_email_send_rate_limit"
        fallback = 3600 if email_limit else 60
        try:
            retry_after = max(1, min(3600, int(response.headers.get("Retry-After", fallback))))
        except (ValueError, TypeError):
            retry_after = fallback
        raise ApiError(
            429,
            "AUTH_EMAIL_LIMIT" if email_limit else "AUTH_RATE_LIMITED",
            "The sign-in email service has reached its sending limit. Try again later."
            if email_limit
            else "Too many sign-in attempts. Wait before trying again.",
            retry_after=retry_after,
        )
    if response.status_code >= 500:
        raise ApiError(503, "AUTH_UNAVAILABLE", "Sign-in is temporarily unavailable")
    if not response.is_success:
        raise ApiError(400, "SIGN_IN_FAILED", "Sign-in failed. Request a new link and try again")
    try:
        body = response.json()
    except ValueError as exc:
        raise ApiError(503, "AUTH_UNAVAILABLE", "Sign-in is temporarily unavailable") from exc
    if not isinstance(body, dict):
        raise ApiError(503, "AUTH_UNAVAILABLE", "Sign-in is temporarily unavailable")
    return body


async def request_code(email: str) -> None:
    await auth_request("otp", {"email": email, "create_user": True})


async def verify_code(email: str, code: str) -> VerifiedUser:
    payload = await auth_request("verify", {"email": email, "token": code, "type": "email"})
    return verified_identity(payload, email)


def verified_identity(payload: dict[str, Any], email: str | None) -> VerifiedUser:
    user = payload.get("user")
    returned_email = user.get("email") if isinstance(user, dict) else None
    if (
        not isinstance(user, dict)
        or not user.get("email_confirmed_at")
        or user.get("is_anonymous") is True
        or not isinstance(returned_email, str)
        or "@" not in returned_email
        or len(returned_email) > 320
        or (email is not None and returned_email.lower() != email.lower())
    ):
        raise ApiError(401, "EMAIL_NOT_VERIFIED", "Verify your email to continue")
    try:
        user_id = uuid.UUID(str(user["id"]))
    except (ValueError, KeyError) as exc:
        raise ApiError(503, "AUTH_UNAVAILABLE", "Sign-in is temporarily unavailable") from exc
    return VerifiedUser(user_id, returned_email.lower())


async def request_link(email: str, challenge: str) -> None:
    await auth_request(
        "otp",
        {
            "email": email,
            "create_user": True,
            "code_challenge": challenge,
            "code_challenge_method": "s256",
        },
        params={"redirect_to": get_settings().auth_callback_url},
    )


async def exchange_link(email: str, code: str, verifier: str) -> VerifiedUser:
    payload = await auth_request(
        "token", {"auth_code": code, "code_verifier": verifier}, params={"grant_type": "pkce"}
    )
    return verified_identity(payload, email)


async def exchange_github(code: str, verifier: str) -> VerifiedUser:
    payload = await auth_request(
        "token", {"auth_code": code, "code_verifier": verifier}, params={"grant_type": "pkce"}
    )
    user = payload.get("user")
    identities = user.get("identities") if isinstance(user, dict) else None
    if not isinstance(identities, list) or not any(
        isinstance(identity, dict) and identity.get("provider") == "github"
        for identity in identities
    ):
        raise ApiError(401, "SIGN_IN_FAILED", "GitHub sign-in could not be verified")
    # Provider tokens (including GitHub tokens) are deliberately discarded.
    return verified_identity(payload, None)
