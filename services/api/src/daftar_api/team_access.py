from __future__ import annotations

import hashlib
import hmac
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from fastapi import Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.models import Approval, Project, Run, User, UserSession, Workspace, WorkspaceMember

AUTH_COOKIE = "daftar_user_session"


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


@dataclass(frozen=True)
class Identity:
    user_id: uuid.UUID
    email: str
    session_hash: str
    csrf_token: str


def identity_from_cookie(db: Session, raw_cookie: str | None) -> Identity:
    if not raw_cookie or len(raw_cookie) > 100:
        raise ApiError(401, "SIGN_IN_REQUIRED", "Sign in to continue")
    row = db.execute(
        select(UserSession, User)
        .join(User, User.id == UserSession.user_id)
        .where(
            UserSession.token_hash == digest(raw_cookie),
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > datetime.now(UTC),
        )
    ).first()
    if row is None:
        raise ApiError(401, "SIGN_IN_REQUIRED", "Your session has expired. Sign in again")
    session, user = row
    return Identity(user.id, user.email, session.token_hash, session.csrf_token)


def require_origin(request: Request) -> None:
    if request.headers.get("Origin") not in get_settings().cors_origins:
        raise ApiError(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed")


def require_user(request: Request) -> Identity:
    if get_settings().deployment_mode != "hosted":
        raise ApiError(403, "TEAM_MODE_REQUIRED", "Team accounts require hosted mode")
    origin = request.headers.get("Origin")
    if origin is not None and origin not in get_settings().cors_origins:
        raise ApiError(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed")
    with SessionLocal() as db:
        identity = identity_from_cookie(db, request.cookies.get(AUTH_COOKIE))
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        require_origin(request)
        if not hmac.compare_digest(request.headers.get("X-Daftar-CSRF", ""), identity.csrf_token):
            raise ApiError(403, "CSRF_VALIDATION_FAILED", "Refresh this page and try again")
    return identity


def require_member(
    db: Session, workspace_id: uuid.UUID, user_id: uuid.UUID, *, owner: bool = False
) -> WorkspaceMember:
    member = db.get(WorkspaceMember, (workspace_id, user_id))
    if member is None:
        raise ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace was not found")
    if owner and member.role != "owner":
        raise ApiError(403, "OWNER_REQUIRED", "Only a workspace owner can do this")
    return member


def workspace_for_resource(db: Session, request: Request) -> uuid.UUID | None:
    params = request.path_params
    try:
        if "project_id" in params:
            return db.scalar(
                select(Project.workspace_id).where(
                    Project.id == uuid.UUID(str(params["project_id"]))
                )
            )
        if "run_id" in params:
            return db.scalar(
                select(Project.workspace_id)
                .join(Run)
                .where(Run.id == uuid.UUID(str(params["run_id"])))
            )
        if "approval_id" in params:
            return db.scalar(
                select(Project.workspace_id)
                .join(Run)
                .join(Approval)
                .where(Approval.id == uuid.UUID(str(params["approval_id"])))
            )
    except ValueError as exc:
        raise ApiError(404, "RESOURCE_NOT_FOUND", "Resource was not found") from exc
    return None


def authorize_project_request(request: Request) -> None:
    if get_settings().deployment_mode == "local" or request.url.path == "/api/v1/health":
        return
    identity = require_user(request)
    request.state.identity = identity
    with SessionLocal() as db:
        if request.path_params:
            workspace_id = workspace_for_resource(db, request)
            member = (
                db.get(WorkspaceMember, (workspace_id, identity.user_id)) if workspace_id else None
            )
            if member is None:
                raise ApiError(404, "RESOURCE_NOT_FOUND", "Resource was not found")
        else:
            raw_workspace = request.headers.get("X-Daftar-Workspace")
            try:
                workspace_id = uuid.UUID(raw_workspace or "")
            except ValueError as exc:
                raise ApiError(400, "WORKSPACE_REQUIRED", "Select a workspace first") from exc
            require_member(db, workspace_id, identity.user_id)
        request.state.workspace_id = workspace_id


def authorize_workspace_write(
    db: Session, request: Request, *, admitting_planning_work: bool = False
) -> Identity | None:
    """Keep the membership check and the core write in the same transaction."""
    if get_settings().deployment_mode == "local":
        return None
    identity: Identity = request.state.identity
    workspace_id: uuid.UUID = request.state.workspace_id
    # Membership changes lock the workspace exclusively before touching tasks and runs.
    # Check queue capacity under an exclusive lock so concurrent admissions share one limit.
    db.scalar(
        select(Workspace.id)
        .where(Workspace.id == workspace_id)
        .with_for_update(read=not admitting_planning_work)
    )
    if db.get(WorkspaceMember, (workspace_id, identity.user_id)) is None:
        raise ApiError(404, "RESOURCE_NOT_FOUND", "Resource was not found")
    return identity


def stream_access_allowed(db: Session, request: Request, run_id: uuid.UUID) -> bool:
    if get_settings().deployment_mode == "local":
        return True
    try:
        identity = identity_from_cookie(db, request.cookies.get(AUTH_COOKIE))
    except ApiError:
        return False
    return (
        db.scalar(
            select(WorkspaceMember.user_id)
            .join(Project, Project.workspace_id == WorkspaceMember.workspace_id)
            .join(Run, Run.project_id == Project.id)
            .where(Run.id == run_id, WorkspaceMember.user_id == identity.user_id)
        )
        is not None
    )


def require_local_runtime() -> None:
    if get_settings().deployment_mode != "local":
        raise ApiError(
            403, "LOCAL_RUNTIME_DISABLED", "Local execution is unavailable in hosted mode"
        )
