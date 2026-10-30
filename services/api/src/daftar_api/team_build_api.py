from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Response
from sqlalchemy import select

from daftar_api.autopilot_service import active_autopilot
from daftar_api.build_context import approved_build_context
from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.events import append_run_event
from daftar_api.github_api import project_access
from daftar_api.models import (
    BuildWorkerPresence,
    GitHubConnection,
    Plan,
    PlanTask,
    Project,
    ProjectRepository,
    TaskCriterionReview,
    TeamBuild,
    TeamVerification,
)
from daftar_api.schemas import EventPayload
from daftar_api.task_execution import BuildTaskResponse, stop_task_executions, task_executions
from daftar_api.task_progress import latest_build, task_progress
from daftar_api.team_access import require_member
from daftar_api.team_api import CurrentUser, DbSession
from daftar_api.team_build_schemas import (
    CriterionReviewRequest,
    PlanTaskProgress,
    TeamBuildCapability,
    TeamBuildCreate,
    TeamBuildList,
    TeamBuildResponse,
    TeamBuildSummary,
)
from daftar_api.team_build_service import (
    build_event,
    configured,
    provider_policy,
    require_provider_consent,
)

router = APIRouter(prefix="/api/v1", tags=["team-builds"])


def build_response(db: DbSession, build: TeamBuild) -> TeamBuildResponse:
    response = TeamBuildResponse.model_validate(build)
    if build.provider_policy:
        response.provider_id = build.provider_policy["provider_id"]
        response.model = build.provider_policy["model"]
    latest = db.scalar(
        select(TeamVerification)
        .where(TeamVerification.build_id == build.id)
        .order_by(TeamVerification.created_at.desc(), TeamVerification.id.desc())
        .limit(1)
    )
    if latest:
        check = next((item for item in latest.checks if item.get("label") == "test"), None)
        if check and type(check.get("exit_code")) is int:
            response.tests = "passed" if check["exit_code"] == 0 else "failed"
        elif latest.state == "PASSED" and check is None:
            response.tests = "not_configured"
    return response


def accessible_build(db: DbSession, build_id: uuid.UUID, user_id: uuid.UUID) -> TeamBuild:
    build = db.get(TeamBuild, build_id)
    if build is None:
        raise ApiError(404, "BUILD_NOT_FOUND", "Build was not found")
    project_access(db, build.project_id, user_id)
    return build


@router.get("/team-builds/{build_id}/tasks", response_model=list[BuildTaskResponse])
def build_tasks(
    build_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> list[BuildTaskResponse]:
    project_id = db.scalar(select(TeamBuild.project_id).where(TeamBuild.id == build_id))
    if project_id is None:
        raise ApiError(404, "BUILD_NOT_FOUND", "Build was not found")
    project_access(db, project_id, identity.user_id)
    return task_executions(db, build_id)


@router.get("/projects/{project_id}/engineering-team", response_model=list[BuildTaskResponse])
def engineering_team(
    project_id: uuid.UUID,
    identity: CurrentUser,
    db: DbSession,
) -> list[BuildTaskResponse]:
    project_access(db, project_id, identity.user_id)
    build_id = db.scalar(
        select(TeamBuild.id)
        .where(TeamBuild.project_id == project_id)
        .order_by(TeamBuild.created_at.desc(), TeamBuild.id.desc())
        .limit(1)
    )
    return task_executions(db, build_id) if build_id else []


@router.get("/projects/{project_id}/build-capability", response_model=TeamBuildCapability)
def capability(project_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> TeamBuildCapability:
    project = project_access(db, project_id, identity.user_id)
    selection = (
        provider_policy(db=db, workspace_id=project.workspace_id)
        if configured(project.workspace_id)
        else None
    )
    presence = db.get(BuildWorkerPresence, project.workspace_id)
    online = bool(presence and presence.last_seen > datetime.now(UTC) - timedelta(seconds=20))
    return TeamBuildCapability(
        configured=configured(project.workspace_id),
        worker_online=online,
        model=selection["model"] if selection else None,
        provider_id=selection["provider_id"] if selection else None,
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
        if prior.plan_id != payload.plan_id or (
            prior.provider_policy and prior.provider_policy["provider_id"] != payload.provider_id
        ):
            raise ApiError(409, "IDEMPOTENCY_CONFLICT", "This request key belongs to another plan")
        return build_response(db, prior)
    if active_autopilot(db, project_id):
        raise ApiError(
            409,
            "AUTOPILOT_ACTIVE",
            "Stop this project's autopilot before launching separate changes",
        )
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
        created_at=datetime.now(UTC),
        repository_id=link.repository_id,
        repository_name=link.full_name,
        provider_policy=require_provider_consent(
            payload.provider_id, db=db, workspace_id=project.workspace_id
        ),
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
    return build_response(db, build)


@router.get("/team-builds/{build_id}", response_model=TeamBuildResponse)
def get_build(build_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> TeamBuildResponse:
    return build_response(db, accessible_build(db, build_id, identity.user_id))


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
        stop_task_executions(db, build.id)
        build.lease_token = None
        build.lease_until = None
        build_event(
            db,
            build,
            EventType.BUILD_CANCELLED,
            "Code generation cancelled; no changes were published.",
        )
        db.commit()
    return build_response(db, build)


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


@router.get("/plans/{plan_id}/task-progress", response_model=PlanTaskProgress)
def get_task_progress(plan_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> PlanTaskProgress:
    plan = db.get(Plan, plan_id)
    if plan is None:
        raise ApiError(404, "PLAN_NOT_FOUND", "Plan was not found")
    project_access(db, plan.run.project_id, identity.user_id)
    return task_progress(db, plan)


@router.post(
    "/team-builds/{build_id}/tasks/{task_id}/criteria/{criterion_index}",
    response_model=PlanTaskProgress,
)
def review_criterion(
    build_id: uuid.UUID,
    task_id: uuid.UUID,
    criterion_index: int,
    payload: CriterionReviewRequest,
    identity: CurrentUser,
    db: DbSession,
) -> PlanTaskProgress:
    build = accessible_build(db, build_id, identity.user_id)
    project_access(db, build.project_id, identity.user_id, owner=True)
    # Serialize both review changes and newer build launches on this project.
    db.scalar(select(Project).where(Project.id == build.project_id).with_for_update())
    latest = latest_build(db, build.plan_id)
    if latest is None or latest.id != build.id or build.state != "REVIEW":
        raise ApiError(409, "BUILD_NOT_REVIEWABLE", "Review the latest ready attempt")
    task = db.get(PlanTask, task_id)
    if task is None or task.plan_id != build.plan_id:
        raise ApiError(404, "TASK_NOT_FOUND", "Task was not found in this approved plan")
    if not 0 <= criterion_index < len(task.acceptance_criteria):
        raise ApiError(422, "CRITERION_NOT_FOUND", "Acceptance criterion was not found")
    review = db.get(TaskCriterionReview, (build.id, task.id, criterion_index))
    if review and review.verified == payload.verified and review.evidence == payload.evidence:
        return task_progress(db, task.plan)
    if payload.expected_revision != (review.revision if review else 0):
        raise ApiError(
            409, "TASK_REVIEW_CHANGED", "This review changed. Refresh before deciding again"
        )
    if review is None:
        review = TaskCriterionReview(
            build_id=build.id, task_id=task.id, criterion_index=criterion_index, revision=1
        )
        db.add(review)
    else:
        review.revision += 1
    review.verified = payload.verified
    review.evidence = payload.evidence
    review.reviewed_by = identity.user_id
    db.flush()
    append_run_event(
        db,
        task.plan.run_id,
        EventType.TASK_UPDATED,
        EventPayload(
            plan_id=task.plan_id,
            build_id=build.id,
            task_id=task.id,
            criterion_index=criterion_index,
            verified=payload.verified,
            message=f"Task {task.ordinal}, criterion {criterion_index + 1}: "
            + ("verified by owner review." if payload.verified else "reopened by owner review."),
        ),
    )
    db.commit()
    return task_progress(db, task.plan)
