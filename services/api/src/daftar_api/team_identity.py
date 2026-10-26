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
        raise ApiError(429, "AUTH_RATE_LIMITED", "Too many attempts. Try again later")
    if response.status_code >= 500:
        raise ApiError(503, "AUTH_UNAVAILABLE", "Sign-in is temporarily unavailable")
    if not response.is_success:
        raise ApiError(400, "SIGN_IN_FAILED", "Sign-in failed. Request a new code and try again")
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


def verified_identity(payload: dict[str, Any], email: str) -> VerifiedUser:
    user = payload.get("user")
    returned_email = user.get("email") if isinstance(user, dict) else None
    if (
        not isinstance(user, dict)
        or not user.get("email_confirmed_at")
        or user.get("is_anonymous") is True
        or not isinstance(returned_email, str)
        or returned_email.lower() != email.lower()
    ):
        raise ApiError(401, "EMAIL_NOT_VERIFIED", "Verify your email to continue")
    try:
        user_id = uuid.UUID(str(user["id"]))
    except (ValueError, KeyError) as exc:
        raise ApiError(503, "AUTH_UNAVAILABLE", "Sign-in is temporarily unavailable") from exc
    return VerifiedUser(user_id, email.lower())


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
