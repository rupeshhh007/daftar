from __future__ import annotations

import base64
import hashlib
import logging
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import case, delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from daftar_api import team_identity
from daftar_api.config import get_settings
from daftar_api.db import SessionLocal, get_db
from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.events import append_run_event
from daftar_api.models import (
    AuthRateBucket,
    Plan,
    PlanTask,
    Project,
    Run,
    SignInAttempt,
    User,
    UserSession,
    Workspace,
    WorkspaceInvitation,
    WorkspaceMember,
)
from daftar_api.schemas import ErrorEnvelope, EventPayload
from daftar_api.team_access import (
    AUTH_COOKIE,
    Identity,
    digest,
    require_member,
    require_origin,
    require_user,
)
from daftar_api.team_schemas import (
    AuthSessionResponse,
    EmailSignIn,
    InvitationAccept,
    InvitationCreated,
    InvitationPreview,
    InvitationResponse,
    MemberResponse,
    OAuthStart,
    SignInDestination,
    SignInOptions,
    SignInRequest,
    UserResponse,
    VerifySignIn,
    WorkspaceCreate,
    WorkspaceDetail,
    WorkspaceResponse,
)

router = APIRouter(prefix="/api/v1", tags=["team"])
DbSession = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[Identity, Depends(require_user)]
logger = logging.getLogger(__name__)


def rate_limit(request: Request, email: str, action: str) -> None:
    """Persist bounded counters across API processes; never retain raw addresses in rate keys."""
    now = datetime.now(UTC)
    limits = [
        (f"{action}:ip:{request.client.host if request.client else 'unknown'}", 30),
    ]
    if action != "oauth":
        limits.append((f"{action}:email:{email}", 5 if action == "send" else 10))
    exceeded = False
    retry_after = 1
    with SessionLocal() as db, db.begin():
        db.execute(
            delete(AuthRateBucket).where(AuthRateBucket.expires_at < now - timedelta(days=1))
        )
        for key, limit in limits:
            statement = insert(AuthRateBucket).values(
                key=digest(key), attempts=1, expires_at=now + timedelta(minutes=15)
            )
            expired = AuthRateBucket.expires_at <= now
            counter = db.execute(
                statement.on_conflict_do_update(
                    index_elements=[AuthRateBucket.key],
                    set_={
                        "attempts": case((expired, 1), else_=AuthRateBucket.attempts + 1),
                        "expires_at": case(
                            (expired, now + timedelta(minutes=15)), else_=AuthRateBucket.expires_at
                        ),
                    },
                ).returning(AuthRateBucket.attempts, AuthRateBucket.expires_at)
            ).one()
            if counter.attempts > limit:
                exceeded = True
                retry_after = max(retry_after, int((counter.expires_at - now).total_seconds()) + 1)
    if exceeded:
        raise ApiError(
            429,
            "AUTH_RATE_LIMITED",
            "Too many sign-in attempts. Wait before trying again.",
            retry_after=retry_after,
        )


def workspace_rows(db: Session, user_id: uuid.UUID) -> list[WorkspaceResponse]:
    return [
        WorkspaceResponse.model_validate({"id": workspace.id, "name": workspace.name, "role": role})
        for workspace, role in db.execute(
            select(Workspace, WorkspaceMember.role)
            .join(WorkspaceMember)
            .where(WorkspaceMember.user_id == user_id)
            .order_by(Workspace.created_at, Workspace.id)
        )
    ]


@router.get("/auth/session", response_model=AuthSessionResponse)
def session_status(request: Request, response: Response, db: DbSession) -> AuthSessionResponse:
    response.headers["Cache-Control"] = "no-store"
    if get_settings().deployment_mode == "local":
        return AuthSessionResponse(mode="local")
    try:
        identity = require_user(request)
    except ApiError as exc:
        if exc.status_code != 401:
            raise
        return AuthSessionResponse(mode="hosted")
    session = db.get(UserSession, identity.session_hash)
    assert session is not None
    return AuthSessionResponse(
        mode="hosted",
        user=UserResponse(id=identity.user_id, email=identity.email),
        csrf_token=identity.csrf_token,
        expires_at=session.expires_at,
        workspaces=workspace_rows(db, identity.user_id),
    )


LOGIN_COOKIE = "daftar_login_attempt"


@router.get("/auth/options", response_model=SignInOptions)
def sign_in_options() -> SignInOptions:
    settings = get_settings()
    return SignInOptions(
        github=settings.deployment_mode == "hosted" and settings.auth_github_enabled
    )


@router.post("/auth/github", response_model=OAuthStart, responses={503: {"model": ErrorEnvelope}})
def start_github(
    payload: SignInDestination, request: Request, response: Response, db: DbSession
) -> OAuthStart:
    require_origin(request)
    settings = get_settings()
    if settings.deployment_mode != "hosted" or not settings.auth_github_enabled:
        raise ApiError(503, "GITHUB_SIGN_IN_UNAVAILABLE", "GitHub sign-in is not configured")
    rate_limit(request, "github", "oauth")
    team_identity.require_auth_available()
    nonce, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(64)
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    )
    with db.begin():
        db.execute(delete(SignInAttempt).where(SignInAttempt.expires_at < datetime.now(UTC)))
        previous = request.cookies.get(LOGIN_COOKIE)
        if previous:
            old = db.get(SignInAttempt, digest(previous))
            if old is not None:
                old.used_at, old.code_verifier = datetime.now(UTC), ""
        db.add(
            SignInAttempt(
                token_hash=digest(nonce),
                provider="github",
                email="",
                code_verifier=verifier,
                return_to=payload.return_to,
                expires_at=datetime.now(UTC) + timedelta(minutes=15),
            )
        )
    response.set_cookie(
        LOGIN_COOKIE,
        nonce,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite="lax",
        path="/api/v1/auth",
        max_age=900,
    )
    response.headers["Cache-Control"] = "no-store"
    return OAuthStart(
        authorization_url=f"{str(settings.supabase_url).rstrip('/')}/auth/v1/authorize?"
        + urlencode(
            {
                "provider": "github",
                "redirect_to": settings.auth_callback_url,
                "code_challenge": challenge,
                "code_challenge_method": "s256",
            }
        )
    )


@router.post("/auth/code", status_code=202)
async def send_code(
    payload: SignInRequest, request: Request, response: Response, db: DbSession
) -> dict[str, bool]:
    require_origin(request)
    if get_settings().deployment_mode != "hosted":
        raise ApiError(503, "AUTH_NOT_CONFIGURED", "Team sign-in is not configured")
    rate_limit(request, payload.email, "send")
    nonce = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64)
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    )
    with db.begin():
        db.execute(delete(SignInAttempt).where(SignInAttempt.expires_at < datetime.now(UTC)))
        db.add(
            SignInAttempt(
                token_hash=digest(nonce),
                email=payload.email,
                code_verifier=verifier,
                return_to=payload.return_to,
                expires_at=datetime.now(UTC) + timedelta(minutes=15),
            )
        )
    try:
        await team_identity.request_link(payload.email, challenge)
    except ApiError:
        with db.begin():
            db.execute(delete(SignInAttempt).where(SignInAttempt.token_hash == digest(nonce)))
        raise
    # A failed resend must leave the previously delivered link usable.
    previous = request.cookies.get(LOGIN_COOKIE)
    if previous:
        with db.begin():
            old = db.get(SignInAttempt, digest(previous))
            if old is not None:
                old.used_at = datetime.now(UTC)
                old.code_verifier = ""
    response.set_cookie(
        LOGIN_COOKIE,
        nonce,
        httponly=True,
        secure=get_settings().auth_cookie_secure,
        samesite="lax",
        path="/api/v1/auth",
        max_age=900,
    )
    response.headers["Cache-Control"] = "no-store"
    return {"accepted": True}


@router.post("/auth/verify", response_model=AuthSessionResponse)
async def verify_sign_in(
    payload: VerifySignIn, request: Request, response: Response, db: DbSession
) -> AuthSessionResponse:
    require_origin(request)
    if get_settings().deployment_mode != "hosted":
        raise ApiError(503, "AUTH_NOT_CONFIGURED", "Team sign-in is not configured")
    rate_limit(request, payload.email, "verify")
    verified = await team_identity.verify_code(payload.email, payload.code)
    return issue_session(verified, request, response, db)


def issue_session(
    verified: team_identity.VerifiedUser, request: Request, response: Response, db: Session
) -> AuthSessionResponse:
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(UTC) + timedelta(seconds=get_settings().auth_session_seconds)
    with db.begin():
        db.execute(
            insert(User)
            .values(id=verified.id, email=verified.email)
            .on_conflict_do_update(index_elements=[User.id], set_={"email": verified.email})
        )
        # Lock the user to bound simultaneous sessions even under concurrent sign-ins.
        db.scalar(select(User).where(User.id == verified.id).with_for_update())
        old_cookie = request.cookies.get(AUTH_COOKIE)
        if old_cookie:
            old_session = db.get(UserSession, digest(old_cookie))
            if old_session is not None:
                old_session.revoked_at = datetime.now(UTC)
        sessions = db.scalars(
            select(UserSession)
            .where(UserSession.user_id == verified.id, UserSession.revoked_at.is_(None))
            .order_by(UserSession.created_at.desc())
        ).all()
        for old in sessions[9:]:
            old.revoked_at = datetime.now(UTC)
        session = UserSession(
            token_hash=digest(token),
            user_id=verified.id,
            csrf_token=secrets.token_urlsafe(32),
            expires_at=expires_at,
        )
        db.add(session)
    response.set_cookie(
        AUTH_COOKIE,
        token,
        httponly=True,
        secure=get_settings().auth_cookie_secure,
        samesite="strict",
        path="/api/v1",
        max_age=get_settings().auth_session_seconds,
    )
    response.headers["Cache-Control"] = "no-store"
    return AuthSessionResponse(
        mode="hosted",
        user=UserResponse(id=verified.id, email=verified.email),
        csrf_token=session.csrf_token,
        expires_at=expires_at,
        workspaces=workspace_rows(db, verified.id),
    )


@router.get("/auth/callback", response_class=RedirectResponse)
async def auth_callback(
    request: Request,
    db: DbSession,
    code: Annotated[str | None, Query(max_length=4000)] = None,
    error: Annotated[str | None, Query(max_length=200)] = None,
) -> RedirectResponse:
    settings = get_settings()
    if settings.deployment_mode != "hosted":
        raise ApiError(403, "TEAM_MODE_REQUIRED", "Team sign-in requires hosted mode")
    response = RedirectResponse(
        f"{settings.web_app_url.rstrip('/')}/app?signin=failed", status_code=303
    )
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    nonce = request.cookies.get(LOGIN_COOKIE)
    response.delete_cookie(
        LOGIN_COOKIE,
        path="/api/v1/auth",
        secure=settings.auth_cookie_secure,
        httponly=True,
        samesite="lax",
    )
    if error or not code or not nonce or len(nonce) > 100:
        logger.info(
            "Sign-in callback rejected: provider_error=%s code_present=%s "
            "browser_cookie_present=%s",
            bool(error),
            bool(code),
            bool(nonce),
        )
        return response
    with db.begin():
        attempt = db.scalar(
            select(SignInAttempt).where(SignInAttempt.token_hash == digest(nonce)).with_for_update()
        )
        if (
            attempt is None
            or attempt.used_at is not None
            or attempt.expires_at <= datetime.now(UTC)
        ):
            return response
        email, verifier, return_to = attempt.email, attempt.code_verifier, attempt.return_to
        provider = attempt.provider
        attempt.used_at = datetime.now(UTC)
        attempt.code_verifier = ""
    try:
        if provider == "github":
            if not settings.auth_github_enabled:
                return response
            verified = await team_identity.exchange_github(code, verifier)
        else:
            verified = await team_identity.exchange_link(email, code, verifier)
    except ApiError:
        return response
    issue_session(verified, request, response, db)
    response.headers["location"] = f"{settings.web_app_url.rstrip('/')}{return_to}"
    return response


@router.post("/auth/logout", status_code=204)
def logout(identity: CurrentUser, db: DbSession, response: Response) -> None:
    with db.begin():
        session = db.get(UserSession, identity.session_hash)
        if session is not None:
            session.revoked_at = datetime.now(UTC)
    response.delete_cookie(
        AUTH_COOKIE,
        path="/api/v1",
        secure=get_settings().auth_cookie_secure,
        httponly=True,
        samesite="strict",
    )
    response.headers["Cache-Control"] = "no-store"


@router.post("/auth/logout-all", status_code=204)
def logout_all(identity: CurrentUser, db: DbSession, response: Response) -> None:
    with db.begin():
        for session in db.scalars(
            select(UserSession).where(
                UserSession.user_id == identity.user_id, UserSession.revoked_at.is_(None)
            )
        ):
            session.revoked_at = datetime.now(UTC)
    response.delete_cookie(
        AUTH_COOKIE,
        path="/api/v1",
        secure=get_settings().auth_cookie_secure,
        httponly=True,
        samesite="strict",
    )


@router.post("/workspaces", response_model=WorkspaceResponse, status_code=201)
def create_workspace(
    payload: WorkspaceCreate, identity: CurrentUser, db: DbSession
) -> WorkspaceResponse:
    with db.begin():
        workspace = Workspace(name=payload.name)
        db.add(workspace)
        db.flush()
        db.add(WorkspaceMember(workspace_id=workspace.id, user_id=identity.user_id, role="owner"))
    return WorkspaceResponse(id=workspace.id, name=workspace.name, role="owner")


@router.get("/workspaces/{workspace_id}", response_model=WorkspaceDetail)
def workspace_detail(
    workspace_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> WorkspaceDetail:
    membership = require_member(db, workspace_id, identity.user_id)
    workspace = db.get(Workspace, workspace_id)
    assert workspace is not None
    members = [
        MemberResponse.model_validate({"id": user.id, "email": user.email, "role": role})
        for user, role in db.execute(
            select(User, WorkspaceMember.role)
            .join(WorkspaceMember)
            .where(WorkspaceMember.workspace_id == workspace_id)
            .order_by(User.email)
        )
    ]
    invitations = (
        db.scalars(
            select(WorkspaceInvitation)
            .where(WorkspaceInvitation.workspace_id == workspace_id)
            .order_by(WorkspaceInvitation.created_at.desc())
            .limit(100)
        ).all()
        if membership.role == "owner"
        else []
    )
    return WorkspaceDetail(
        workspace=WorkspaceResponse.model_validate(
            {"id": workspace.id, "name": workspace.name, "role": membership.role}
        ),
        members=members,
        invitations=[InvitationResponse.model_validate(item) for item in invitations],
    )


@router.post(
    "/workspaces/{workspace_id}/invitations", response_model=InvitationCreated, status_code=201
)
def invite_member(
    workspace_id: uuid.UUID, payload: EmailSignIn, identity: CurrentUser, db: DbSession
) -> InvitationCreated:
    token = secrets.token_urlsafe(32)
    with db.begin():
        db.scalar(select(Workspace).where(Workspace.id == workspace_id).with_for_update())
        require_member(db, workspace_id, identity.user_id, owner=True)
        existing_user = db.scalar(select(User.id).where(User.email == payload.email))
        if (
            existing_user is not None
            and db.get(WorkspaceMember, (workspace_id, existing_user)) is not None
        ):
            raise ApiError(409, "ALREADY_A_MEMBER", "This person is already in the workspace")
        # Reissuing an invitation invalidates the previous link for this address.
        for prior in db.scalars(
            select(WorkspaceInvitation).where(
                WorkspaceInvitation.workspace_id == workspace_id,
                WorkspaceInvitation.email == payload.email,
                WorkspaceInvitation.accepted_at.is_(None),
                WorkspaceInvitation.revoked_at.is_(None),
            )
        ):
            prior.revoked_at = datetime.now(UTC)
        invitation = WorkspaceInvitation(
            workspace_id=workspace_id,
            email=payload.email,
            token_hash=digest(token),
            invited_by=identity.user_id,
            expires_at=datetime.now(UTC) + timedelta(days=7),
        )
        db.add(invitation)
        db.flush()
    return InvitationCreated.model_validate(
        {**InvitationResponse.model_validate(invitation).model_dump(), "token": token}
    )


@router.post("/invitations/preview", response_model=InvitationPreview)
def preview_invitation(
    payload: InvitationAccept, identity: CurrentUser, db: DbSession
) -> InvitationPreview:
    invitation = db.scalar(
        select(WorkspaceInvitation).where(WorkspaceInvitation.token_hash == digest(payload.token))
    )
    if (
        invitation is None
        or invitation.email != identity.email
        or invitation.revoked_at is not None
        or invitation.expires_at <= datetime.now(UTC)
    ):
        raise ApiError(
            404,
            "INVITATION_UNAVAILABLE",
            "This invitation is unavailable or belongs to a different email",
        )
    workspace = db.get(Workspace, invitation.workspace_id)
    if workspace is None:
        raise ApiError(404, "INVITATION_UNAVAILABLE", "Invitation was not found")
    member = db.get(WorkspaceMember, (workspace.id, identity.user_id))
    if invitation.accepted_at is not None and member is None:
        raise ApiError(409, "INVITATION_ALREADY_USED", "Request a new invitation to rejoin")
    return InvitationPreview(
        workspace_name=workspace.name,
        expires_at=invitation.expires_at.astimezone(UTC),
        already_member=member is not None,
    )


@router.post("/invitations/accept", response_model=WorkspaceResponse)
def accept_invitation(
    payload: InvitationAccept, identity: CurrentUser, db: DbSession
) -> WorkspaceResponse:
    with db.begin():
        invitation = db.scalar(
            select(WorkspaceInvitation).where(
                WorkspaceInvitation.token_hash == digest(payload.token)
            )
        )
        if invitation is None:
            raise ApiError(404, "INVITATION_UNAVAILABLE", "Invitation was not found")
        db.scalar(
            select(Workspace).where(Workspace.id == invitation.workspace_id).with_for_update()
        )
        db.refresh(invitation, with_for_update=True)
        if (
            invitation is None
            or invitation.email != identity.email
            or invitation.revoked_at is not None
            or invitation.expires_at <= datetime.now(UTC)
        ):
            raise ApiError(
                404,
                "INVITATION_UNAVAILABLE",
                "This invitation is unavailable or belongs to a different email",
            )
        workspace = db.scalar(
            select(Workspace).where(Workspace.id == invitation.workspace_id).with_for_update()
        )
        assert workspace is not None
        membership = db.get(WorkspaceMember, (workspace.id, identity.user_id))
        if invitation.accepted_at is not None and membership is None:
            raise ApiError(409, "INVITATION_ALREADY_USED", "Request a new invitation to rejoin")
        if membership is None:
            membership = WorkspaceMember(
                workspace_id=workspace.id, user_id=identity.user_id, role="member"
            )
            db.add(membership)
        invitation.accepted_at = invitation.accepted_at or datetime.now(UTC)
    return WorkspaceResponse.model_validate(
        {"id": workspace.id, "name": workspace.name, "role": membership.role}
    )


@router.delete("/workspaces/{workspace_id}/invitations/{invitation_id}", status_code=204)
def revoke_invitation(
    workspace_id: uuid.UUID, invitation_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> None:
    with db.begin():
        db.scalar(select(Workspace).where(Workspace.id == workspace_id).with_for_update())
        require_member(db, workspace_id, identity.user_id, owner=True)
        invitation = db.scalar(
            select(WorkspaceInvitation)
            .where(
                WorkspaceInvitation.id == invitation_id,
                WorkspaceInvitation.workspace_id == workspace_id,
            )
            .with_for_update()
        )
        if invitation is None:
            raise ApiError(404, "INVITATION_UNAVAILABLE", "Invitation was not found")
        invitation.revoked_at = invitation.revoked_at or datetime.now(UTC)


@router.delete("/workspaces/{workspace_id}/members/{user_id}", status_code=204)
def remove_member(
    workspace_id: uuid.UUID, user_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> None:
    with db.begin():
        db.scalar(select(Workspace).where(Workspace.id == workspace_id).with_for_update())
        require_member(db, workspace_id, identity.user_id, owner=identity.user_id != user_id)
        member = db.get(WorkspaceMember, (workspace_id, user_id))
        if member is None:
            raise ApiError(404, "MEMBER_NOT_FOUND", "Member was not found")
        if member.role == "owner":
            raise ApiError(409, "OWNER_CANNOT_LEAVE", "The workspace owner cannot be removed")
        tasks = db.scalars(
            select(PlanTask)
            .join(Plan)
            .join(Run)
            .join(Project)
            .where(Project.workspace_id == workspace_id, PlanTask.assigned_user_id == user_id)
            .with_for_update(of=PlanTask)
        ).all()
        for task in tasks:
            task.assigned_user_id = None
            task.assignment_revision += 1
            plan = db.get(Plan, task.plan_id)
            assert plan is not None
            append_run_event(
                db,
                plan.run_id,
                EventType.TASK_UPDATED,
                EventPayload(
                    task_id=task.id,
                    message="Task released after its teammate left the workspace.",
                ),
            )
        db.delete(member)
