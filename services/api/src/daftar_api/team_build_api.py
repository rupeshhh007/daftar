from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Response
from sqlalchemy import select

from daftar_api.build_context import approved_build_context
from daftar_api.config import get_settings
from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.github_api import project_access
from daftar_api.models import (
    BuildWorkerPresence,
    GitHubConnection,
    Plan,
    Project,
    ProjectRepository,
    TeamBuild,
)
from daftar_api.team_access import require_member
from daftar_api.team_api import CurrentUser, DbSession
from daftar_api.team_build_schemas import (
    TeamBuildCapability,
    TeamBuildCreate,
    TeamBuildList,
    TeamBuildResponse,
    TeamBuildSummary,
)
from daftar_api.team_build_service import build_event, configured

router = APIRouter(prefix="/api/v1", tags=["team-builds"])


def accessible_build(db: DbSession, build_id: uuid.UUID, user_id: uuid.UUID) -> TeamBuild:
    build = db.get(TeamBuild, build_id)
    if build is None:
        raise ApiError(404, "BUILD_NOT_FOUND", "Build was not found")
    project_access(db, build.project_id, user_id)
    return build


@router.get("/projects/{project_id}/build-capability", response_model=TeamBuildCapability)
def capability(project_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> TeamBuildCapability:
    project = project_access(db, project_id, identity.user_id)
    presence = db.get(BuildWorkerPresence, project.workspace_id)
    online = bool(presence and presence.last_seen > datetime.now(UTC) - timedelta(seconds=20))
    return TeamBuildCapability(
        configured=configured(project.workspace_id),
        worker_online=online,
        model=get_settings().planning_model,
    )


@router.get("/projects/{project_id}/builds", response_model=TeamBuildList)
def list_builds(project_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> TeamBuildList:
    project_access(db, project_id, identity.user_id)
    rows = db.execute(
        select(
            TeamBuild.id,
            TeamBuild.project_id,
            TeamBuild.plan_id,
            TeamBuild.state,
            TeamBuild.created_at,
        )
        .where(TeamBuild.project_id == project_id)
        .order_by(TeamBuild.created_at.desc())
        .limit(20)
    ).mappings()
    return TeamBuildList(items=[TeamBuildSummary.model_validate(row) for row in rows])


@router.post("/projects/{project_id}/builds", response_model=TeamBuildResponse)
def create_build(
    project_id: uuid.UUID, payload: TeamBuildCreate, identity: CurrentUser, db: DbSession
) -> TeamBuildResponse:
    project = project_access(db, project_id, identity.user_id, owner=True)
    db.scalar(select(Project).where(Project.id == project_id).with_for_update())
    prior = db.scalar(
        select(TeamBuild).where(
            TeamBuild.project_id == project_id, TeamBuild.idempotency_key == payload.idempotency_key
        )
    )
    if prior:
        if prior.plan_id != payload.plan_id:
            raise ApiError(409, "IDEMPOTENCY_CONFLICT", "This request key belongs to another plan")
        return TeamBuildResponse.model_validate(prior)
    if not configured(project.workspace_id):
        raise ApiError(
            409, "BUILD_SETUP_REQUIRED", "Configure the workspace's changes worker first"
        )
    presence = db.get(BuildWorkerPresence, project.workspace_id)
    if not presence or presence.last_seen < datetime.now(UTC) - timedelta(seconds=20):
        raise ApiError(
            503,
            "BUILD_WORKER_OFFLINE",
            "The changes worker is offline. Try again when it reconnects",
        )
    plan = db.get(Plan, payload.plan_id)
    if not plan or plan.run.project_id != project_id:
        raise ApiError(404, "PLAN_NOT_FOUND", "Plan was not found")
    approved_build_context(db, plan.id, "Generate reviewable changes")
    link = db.get(ProjectRepository, project_id)
    if not link or not db.get(GitHubConnection, project.workspace_id):
        raise ApiError(
            409, "REPOSITORY_NOT_LINKED", "Connect the project's GitHub repository first"
        )
    active = db.scalar(
        select(TeamBuild.id).where(
            TeamBuild.project_id == project_id, TeamBuild.state.in_(["QUEUED", "GENERATING"])
        )
    )
    if active:
        raise ApiError(409, "BUILD_ALREADY_ACTIVE", "This project already has changes in progress")
    build = TeamBuild(
        project_id=project_id,
        plan_id=plan.id,
        requested_by=identity.user_id,
        idempotency_key=payload.idempotency_key,
        state="QUEUED",
        repository_id=link.repository_id,
        repository_name=link.full_name,
    )
    db.add(build)
    db.flush()
    build_event(
        db,
        build,
        EventType.BUILD_QUEUED,
        "Reviewable code changes queued; no code has run or been published.",
    )
    db.commit()
    return TeamBuildResponse.model_validate(build)


@router.get("/team-builds/{build_id}", response_model=TeamBuildResponse)
def get_build(build_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> TeamBuildResponse:
    return TeamBuildResponse.model_validate(accessible_build(db, build_id, identity.user_id))


@router.post("/team-builds/{build_id}/cancel", response_model=TeamBuildResponse)
def cancel_build(build_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> TeamBuildResponse:
    build = accessible_build(db, build_id, identity.user_id)
    project = db.get(Project, build.project_id)
    assert project is not None
    require_member(db, project.workspace_id, identity.user_id, owner=True)
    locked = db.scalar(select(TeamBuild).where(TeamBuild.id == build_id).with_for_update())
    assert locked is not None
    build = locked
    if build.state in {"QUEUED", "GENERATING"}:
        build.state = "CANCELLED"
        build.lease_token = None
        build.lease_until = None
        build_event(
            db,
            build,
            EventType.BUILD_CANCELLED,
            "Code generation cancelled; no changes were published.",
        )
        db.commit()
    return TeamBuildResponse.model_validate(build)


@router.get("/team-builds/{build_id}/patch")
def download_patch(build_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> Response:
    build = accessible_build(db, build_id, identity.user_id)
    if build.state != "REVIEW":
        raise ApiError(409, "BUILD_NOT_READY", "Changes are not ready to download")
    return Response(
        content=build.patch,
        media_type="text/plain",
        headers={
            "Content-Disposition": f'attachment; filename="daftar-{build.id}.patch"',
            "Cache-Control": "no-store",
        },
    )
