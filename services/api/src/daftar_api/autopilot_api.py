from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter
from sqlalchemy import select

from daftar_api.autopilot_schemas import (
    AutopilotAttempt,
    AutopilotCreate,
    AutopilotResponse,
    AutopilotStatus,
)
from daftar_api.autopilot_service import (
    ACTIVE,
    active_autopilot,
    attempts,
    latest_check,
    queue_build,
    stop_children,
    transition,
)
from daftar_api.build_context import approved_build_context
from daftar_api.errors import ApiError
from daftar_api.models import (
    BuildWorkerPresence,
    GitHubConnection,
    MissionAutopilot,
    Project,
    ProjectRepository,
    TeamBuild,
    TeamVerification,
)
from daftar_api.task_collaboration import accessible_plan
from daftar_api.task_progress import latest_build
from daftar_api.team_api import CurrentUser, DbSession
from daftar_api.team_build_service import configured as generation_configured
from daftar_api.team_build_service import provider_policy, require_provider_consent
from daftar_api.verification_service import configured as execution_configured

router = APIRouter(prefix="/api/v1", tags=["mission-autopilot"])


def response(db: DbSession, row: MissionAutopilot) -> AutopilotResponse:
    children = []
    for build in attempts(db, row.id):
        check = latest_check(db, build.id)
        children.append(
            AutopilotAttempt(
                build_id=build.id,
                iteration=build.autopilot_iteration or 1,
                build_state=build.state,
                verification_id=check.id if check else None,
                verification_state=check.state if check else None,
            )
        )
    return AutopilotResponse(
        id=row.id,
        plan_id=row.plan_id,
        state=row.state,
        phase=row.phase,
        max_attempts=row.max_attempts,
        created_at=row.created_at,
        attempts=children,
    )


@router.get("/plans/{plan_id}/autopilot", response_model=AutopilotStatus)
def status(plan_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> AutopilotStatus:
    _, project = accessible_plan(db, plan_id, identity.user_id)
    presence = db.get(BuildWorkerPresence, project.workspace_id)
    cutoff = datetime.now(UTC) - timedelta(seconds=20)
    latest = db.scalar(
        select(MissionAutopilot)
        .where(MissionAutopilot.plan_id == plan_id)
        .order_by(MissionAutopilot.created_at.desc(), MissionAutopilot.id.desc())
        .limit(1)
    )
    return AutopilotStatus(
        configured=generation_configured(project.workspace_id)
        and execution_configured(project.workspace_id),
        worker_online=bool(
            presence
            and presence.autopilot_last_seen
            and presence.autopilot_last_seen > cutoff
            and presence.last_seen > cutoff
            and presence.execution_last_seen
            and presence.execution_last_seen > cutoff
        ),
        latest=response(db, latest) if latest else None,
        provider_id=provider_policy(db=db, workspace_id=project.workspace_id)["provider_id"]
        if generation_configured(project.workspace_id)
        else None,
    )


@router.post("/plans/{plan_id}/autopilot", response_model=AutopilotResponse)
def start(
    plan_id: uuid.UUID, payload: AutopilotCreate, identity: CurrentUser, db: DbSession
) -> AutopilotResponse:
    plan, project = accessible_plan(db, plan_id, identity.user_id)
    from daftar_api.team_access import require_member

    require_member(db, project.workspace_id, identity.user_id, owner=True)
    db.scalar(select(Project).where(Project.id == project.id).with_for_update())
    prior = db.scalar(
        select(MissionAutopilot).where(
            MissionAutopilot.project_id == project.id,
            MissionAutopilot.idempotency_key == payload.idempotency_key,
        )
    )
    if prior:
        if (
            prior.plan_id != plan.id
            or prior.max_attempts != payload.max_attempts
            or (
                prior.provider_policy
                and prior.provider_policy["provider_id"] != payload.provider_id
            )
        ):
            raise ApiError(
                409,
                "AUTOPILOT_REQUEST_REUSED",
                "This request belongs to a different autopilot launch",
            )
        return response(db, prior)
    approved_build_context(db, plan.id, "Build and check this approved mission")
    availability = status(plan_id, identity, db)
    if not availability.configured or not availability.worker_online:
        raise ApiError(
            503,
            "AUTOPILOT_WORKERS_UNAVAILABLE",
            "The changes, checks and mission workers must be online",
        )
    if (
        active_autopilot(db, project.id)
        or db.scalar(
            select(TeamBuild.id).where(
                TeamBuild.project_id == project.id, TeamBuild.state.in_(["QUEUED", "GENERATING"])
            )
        )
        or db.scalar(
            select(TeamVerification.id)
            .join(TeamBuild)
            .where(
                TeamBuild.project_id == project.id,
                TeamVerification.state.in_(["QUEUED", "RUNNING"]),
            )
        )
    ):
        raise ApiError(409, "PROJECT_WORK_ACTIVE", "This project already has work in progress")
    link = db.get(ProjectRepository, project.id)
    if link is None or db.get(GitHubConnection, project.workspace_id) is None:
        raise ApiError(409, "REPOSITORY_NOT_LINKED", "Connect the project repository first")
    row = MissionAutopilot(
        project_id=project.id,
        plan_id=plan.id,
        requested_by=identity.user_id,
        idempotency_key=payload.idempotency_key,
        state="BUILDING",
        phase="Queued",
        max_attempts=payload.max_attempts,
        consented_at=datetime.now(UTC),
        provider_policy=require_provider_consent(
            payload.provider_id, db=db, workspace_id=project.workspace_id
        ),
    )
    db.add(row)
    db.flush()
    parent = latest_build(db, plan.id)
    if parent and (parent.state != "REVIEW" or parent.repository_id != link.repository_id):
        parent = None
    queue_build(db, row, parent, link.repository_id, link.full_name, reuse=parent is not None)
    db.commit()
    return response(db, row)


@router.post("/plans/{plan_id}/autopilot/{autopilot_id}/cancel", response_model=AutopilotResponse)
def cancel(
    plan_id: uuid.UUID, autopilot_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> AutopilotResponse:
    _, project = accessible_plan(db, plan_id, identity.user_id)
    from daftar_api.team_access import require_member

    require_member(db, project.workspace_id, identity.user_id, owner=True)
    db.scalar(select(Project).where(Project.id == project.id).with_for_update())
    row = db.get(MissionAutopilot, autopilot_id)
    if row is None or row.plan_id != plan_id:
        raise ApiError(404, "AUTOPILOT_NOT_FOUND", "Mission attempt was not found")
    if row.state in ACTIVE:
        stop_children(db, row)
        transition(db, row, "CANCELLED", "Mission work stopped; retained patches remain available")
        db.commit()
    return response(db, row)
