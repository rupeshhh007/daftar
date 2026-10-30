from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Response
from sqlalchemy import select

from daftar_api.autopilot_service import active_autopilot
from daftar_api.build_context import approved_build_context
from daftar_api.config import get_settings
from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.github_api import project_access
from daftar_api.models import (
    BuildWorkerPresence,
    Project,
    TeamBuild,
    TeamVerification,
    VerificationArtifact,
)
from daftar_api.team_api import CurrentUser, DbSession
from daftar_api.team_build_api import accessible_build
from daftar_api.verification_schemas import (
    VerificationCreate,
    VerificationResponse,
    VerificationStatus,
    VerificationSummary,
)
from daftar_api.verification_service import configured, verification_event

router = APIRouter(prefix="/api/v1", tags=["team-verification"])


@router.get(
    "/team-verifications/{verification_id}/artifacts/{artifact_id}", response_class=Response
)
def artifact(
    verification_id: uuid.UUID, artifact_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> Response:
    check = db.get(TeamVerification, verification_id)
    if check is None:
        raise ApiError(404, "VERIFICATION_NOT_FOUND", "Verification was not found")
    accessible_build(db, check.build_id, identity.user_id)
    image = db.get(VerificationArtifact, artifact_id)
    if image is None or image.verification_id != verification_id:
        raise ApiError(404, "ARTIFACT_NOT_FOUND", "Screenshot was not found")
    return Response(
        content=image.data,
        media_type="image/jpeg",
        headers={
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": 'inline; filename="viewport.jpg"',
        },
    )


@router.get("/team-builds/{build_id}/verification", response_model=VerificationStatus)
def status(build_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> VerificationStatus:
    build = accessible_build(db, build_id, identity.user_id)
    project = db.get(Project, build.project_id)
    assert project is not None
    presence = db.get(BuildWorkerPresence, project.workspace_id)
    latest = db.scalar(
        select(TeamVerification)
        .where(TeamVerification.build_id == build_id)
        .order_by(TeamVerification.created_at.desc(), TeamVerification.id.desc())
        .limit(1)
    )
    return VerificationStatus(
        execution_backend=get_settings().execution_backend,
        configured=configured(project.workspace_id),
        worker_online=bool(
            presence
            and presence.execution_backend == get_settings().execution_backend
            and presence.execution_last_seen
            and presence.execution_last_seen > datetime.now(UTC) - timedelta(seconds=20)
        ),
        latest=VerificationResponse.model_validate(latest) if latest else None,
        history=[
            VerificationSummary.model_validate(row)
            for row in db.execute(
                select(TeamVerification.id, TeamVerification.state, TeamVerification.created_at)
                .where(TeamVerification.build_id == build_id)
                .order_by(TeamVerification.created_at.desc(), TeamVerification.id.desc())
                .limit(20)
            ).mappings()
        ],
    )


@router.post("/team-builds/{build_id}/verification", response_model=VerificationResponse)
def launch(
    build_id: uuid.UUID, payload: VerificationCreate, identity: CurrentUser, db: DbSession
) -> VerificationResponse:
    build = accessible_build(db, build_id, identity.user_id)
    project = project_access(db, build.project_id, identity.user_id, owner=True)
    db.scalar(select(Project).where(Project.id == project.id).with_for_update())
    prior = db.scalar(
        select(TeamVerification).where(
            TeamVerification.build_id == build_id,
            TeamVerification.idempotency_key == payload.idempotency_key,
        )
    )
    if prior:
        if prior.execution_backend != payload.execution_backend:
            raise ApiError(
                409, "EXECUTION_BACKEND_CHANGED", "This request used another execution backend"
            )
        return VerificationResponse.model_validate(prior)
    if payload.execution_backend != get_settings().execution_backend:
        raise ApiError(
            409,
            "EXECUTION_BACKEND_CHANGED",
            "Execution backend changed; refresh and review the destination",
        )
    if active_autopilot(db, project.id):
        raise ApiError(409, "AUTOPILOT_ACTIVE", "The mission worker manages this project's checks")
    if not configured(project.workspace_id):
        raise ApiError(
            409, "EXECUTION_SETUP_REQUIRED", "Configure this workspace's isolated execution worker"
        )
    presence = db.get(BuildWorkerPresence, project.workspace_id)
    if (
        not presence
        or presence.execution_backend != payload.execution_backend
        or not presence.execution_last_seen
        or presence.execution_last_seen < datetime.now(UTC) - timedelta(seconds=20)
    ):
        raise ApiError(503, "EXECUTION_WORKER_OFFLINE", "The execution worker is offline")
    if build.state != "REVIEW" or not build.base_commit or not build.patch:
        raise ApiError(409, "BUILD_NOT_REVIEWABLE", "Generate a source patch before running checks")
    approved_build_context(db, build.plan_id, "Verify this approved patch")
    active = db.scalar(
        select(TeamVerification.id)
        .join(TeamBuild)
        .where(
            TeamBuild.project_id == project.id, TeamVerification.state.in_(["QUEUED", "RUNNING"])
        )
    )
    if active:
        raise ApiError(
            409, "VERIFICATION_ALREADY_ACTIVE", "This project already has verification in progress"
        )
    now = datetime.now(UTC)
    attempt = TeamVerification(
        build_id=build.id,
        requested_by=identity.user_id,
        idempotency_key=payload.idempotency_key,
        state="QUEUED",
        phase="Queued",
        created_at=now,
        source_transfer_consented_at=now,
        execution_backend=payload.execution_backend,
        patch_digest=hashlib.sha256(build.patch.encode()).hexdigest(),
    )
    db.add(attempt)
    db.flush()
    verification_event(
        db,
        attempt,
        EventType.VERIFICATION_QUEUED,
        "Isolated repository checks queued with explicit source-transfer consent.",
    )
    db.commit()
    return VerificationResponse.model_validate(attempt)


@router.post("/team-verifications/{verification_id}/cancel", response_model=VerificationResponse)
def cancel(
    verification_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> VerificationResponse:
    attempt = db.get(TeamVerification, verification_id)
    if attempt is None:
        raise ApiError(404, "VERIFICATION_NOT_FOUND", "Verification was not found")
    build = accessible_build(db, attempt.build_id, identity.user_id)
    project_access(db, build.project_id, identity.user_id, owner=True)
    attempt = db.scalar(
        select(TeamVerification).where(TeamVerification.id == verification_id).with_for_update()
    )
    assert attempt is not None
    if attempt.state in {"QUEUED", "RUNNING"}:
        attempt.state = "CANCELLED"
        attempt.phase = "Cancelled"
        attempt.lease_token = None
        attempt.lease_until = None
        verification_event(
            db,
            attempt,
            EventType.VERIFICATION_CANCELLED,
            "Isolated verification cancelled; no code was published.",
        )
        db.commit()
    return VerificationResponse.model_validate(attempt)


@router.get("/team-verifications/{verification_id}", response_model=VerificationResponse)
def get_verification(
    verification_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> VerificationResponse:
    attempt = db.get(TeamVerification, verification_id)
    if attempt is None:
        raise ApiError(404, "VERIFICATION_NOT_FOUND", "Verification was not found")
    accessible_build(db, attempt.build_id, identity.user_id)
    return VerificationResponse.model_validate(attempt)
