from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter
from sqlalchemy import select

from daftar_api.autopilot_schemas import (
    AutopilotAttempt,
    AutopilotCreate,
    AutopilotResponse,
    AutopilotSetupBlocker,
    AutopilotStatus,
    MissionResources,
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
from daftar_api.config import get_settings
from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.events import append_run_event
from daftar_api.framework_references import missing_required_guides
from daftar_api.models import (
    BuildAgentReview,
    BuildWorkerPresence,
    GitHubConnection,
    MissionAutopilot,
    Project,
    ProjectRepository,
    TaskCriterionReview,
    TeamBuild,
    TeamVerification,
)
from daftar_api.planning import approved_execution_policy
from daftar_api.provider_accounts import policy_for
from daftar_api.review_schemas import ReviewResponse
from daftar_api.schemas import EventPayload
from daftar_api.task_collaboration import accessible_plan
from daftar_api.task_execution import task_executions
from daftar_api.task_progress import latest_build
from daftar_api.team_api import CurrentUser, DbSession
from daftar_api.team_build_schemas import TeamBuildSummary
from daftar_api.team_build_service import configured as generation_configured
from daftar_api.team_build_service import provider_policy, require_provider_consent
from daftar_api.verification_service import configured as execution_configured

router = APIRouter(prefix="/api/v1", tags=["mission-autopilot"])


def response(db: DbSession, row: MissionAutopilot) -> AutopilotResponse:
    children = []
    for build in attempts(db, row.id):
        check = latest_check(db, build.id)
        review = (
            db.scalar(select(BuildAgentReview).where(BuildAgentReview.verification_id == check.id))
            if check
            else None
        )
        children.append(
            AutopilotAttempt(
                tasks=task_executions(db, build.id),
                review=ReviewResponse.model_validate(review) if review else None,
                build_id=build.id,
                iteration=build.autopilot_iteration or 1,
                build_state=build.state,
                verification_id=check.id if check else None,
                verification_state=check.state if check else None,
            )
        )
    return AutopilotResponse(
        parallel_tasks=row.parallel_tasks,
        execution_backend=row.execution_backend,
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
    plan, project = accessible_plan(db, plan_id, identity.user_id)
    allocation = approved_execution_policy(plan.structured_spec)
    engineer_count = sum(task.assignee_role == "ENGINEER" for task in plan.tasks)
    presence = db.get(BuildWorkerPresence, project.workspace_id)
    cutoff = datetime.now(UTC) - timedelta(seconds=20)
    latest = db.scalar(
        select(MissionAutopilot)
        .where(MissionAutopilot.plan_id == plan_id)
        .order_by(MissionAutopilot.created_at.desc(), MissionAutopilot.id.desc())
        .limit(1)
    )
    current_state = db.scalar(
        select(TeamBuild.state)
        .where(TeamBuild.plan_id == plan.id)
        .order_by(TeamBuild.created_at.desc(), TeamBuild.id.desc())
        .limit(1)
    )
    link = db.get(ProjectRepository, project.id)
    repository_connected = (
        link is not None and db.get(GitHubConnection, project.workspace_id) is not None
    )
    generation_ready = generation_configured(project.workspace_id)
    setup_blocker: AutopilotSetupBlocker | None = None
    if not repository_connected:
        setup_blocker = "repository"
    elif not generation_ready:
        setup_blocker = "generation"
    elif not execution_configured(project.workspace_id):
        setup_blocker = "verification"
    retained = None
    if current_state in {"FAILED", "INTERRUPTED", "CANCELLED"} and link:
        retained = (
            db.execute(
                select(
                    TeamBuild.id,
                    TeamBuild.project_id,
                    TeamBuild.plan_id,
                    TeamBuild.state,
                    TeamBuild.created_at,
                )
                .where(
                    TeamBuild.plan_id == plan.id,
                    TeamBuild.project_id == project.id,
                    TeamBuild.repository_id == link.repository_id,
                    TeamBuild.state == "REVIEW",
                    TeamBuild.patch != "",
                    TeamBuild.base_commit.is_not(None),
                    TeamBuild.source_inspections != [],
                    ~select(TaskCriterionReview.build_id)
                    .where(
                        TaskCriterionReview.build_id == TeamBuild.id,
                        TaskCriterionReview.verified.is_(False),
                    )
                    .exists(),
                )
                .order_by(TeamBuild.created_at.desc(), TeamBuild.id.desc())
                .limit(1)
            )
            .mappings()
            .first()
        )
    return AutopilotStatus(
        reviewer_provider_id=policy_for(db, project.workspace_id, "REVIEWER")["provider_id"]
        if generation_ready
        else None,
        retained_build=TeamBuildSummary.model_validate(retained) if retained else None,
        resources=MissionResources(
            engineering_tasks=engineer_count,
            max_parallel_engineers=min(
                engineer_count, allocation.max_parallel_engineers if allocation else 2
            ),
            allocation_source="manager" if allocation else "legacy",
            rationale=allocation.rationale if allocation else None,
        ),
        execution_backend=get_settings().execution_backend,
        configured=setup_blocker is None,
        setup_blocker=setup_blocker,
        worker_online=bool(
            presence
            and presence.execution_backend == get_settings().execution_backend
            and presence.autopilot_last_seen
            and presence.autopilot_last_seen > cutoff
            and presence.last_seen > cutoff
            and presence.execution_last_seen
            and presence.execution_last_seen > cutoff
        ),
        latest=response(db, latest) if latest else None,
        provider_id=provider_policy(db=db, workspace_id=project.workspace_id)["provider_id"]
        if generation_ready
        else None,
    )


@router.post("/plans/{plan_id}/autopilot", response_model=AutopilotResponse)
def start(
    plan_id: uuid.UUID, payload: AutopilotCreate, identity: CurrentUser, db: DbSession
) -> AutopilotResponse:
    return _start(plan_id, payload, identity, db)


@router.post("/team-builds/{build_id}/resume", response_model=AutopilotResponse)
def resume_retained_build(
    build_id: uuid.UUID, payload: AutopilotCreate, identity: CurrentUser, db: DbSession
) -> AutopilotResponse:
    build = db.get(TeamBuild, build_id)
    if build is None:
        raise ApiError(404, "BUILD_NOT_FOUND", "Retained patch was not found")
    # This endpoint scopes idempotency to the retained patch. A lost response
    # retries this action, rather than creating another mission run.
    request_key = (
        "resume-" + hashlib.sha256(f"{build_id}:{payload.idempotency_key}".encode()).hexdigest()
    )
    return _start(
        build.plan_id,
        payload.model_copy(update={"idempotency_key": request_key}),
        identity,
        db,
        retained_build_id=build_id,
    )


def _start(
    plan_id: uuid.UUID,
    payload: AutopilotCreate,
    identity: CurrentUser,
    db: DbSession,
    *,
    retained_build_id: uuid.UUID | None = None,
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
        children = attempts(db, prior.id) if retained_build_id else []
        if (
            prior.parallel_tasks != payload.parallel_tasks
            or (prior.reviewer_policy or {}).get("provider_id") != payload.reviewer_provider_id
            or prior.execution_backend != payload.execution_backend
            or prior.plan_id != plan.id
            or prior.max_attempts != payload.max_attempts
            or (
                prior.provider_policy
                and prior.provider_policy["provider_id"] != payload.provider_id
            )
            or (
                retained_build_id
                and (not children or children[0].parent_build_id != retained_build_id)
            )
        ):
            raise ApiError(
                409,
                "AUTOPILOT_REQUEST_REUSED",
                "This request belongs to a different autopilot launch",
            )
        return response(db, prior)
    if payload.execution_backend != get_settings().execution_backend:
        raise ApiError(
            409,
            "EXECUTION_BACKEND_CHANGED",
            "Execution backend changed; refresh and review the destination",
        )
    approved_build_context(db, plan.id, "Build and check this approved mission")
    link = db.get(ProjectRepository, project.id)
    if link is None or db.get(GitHubConnection, project.workspace_id) is None:
        raise ApiError(409, "REPOSITORY_NOT_LINKED", "Connect the project repository first")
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
    row = MissionAutopilot(
        project_id=project.id,
        plan_id=plan.id,
        requested_by=identity.user_id,
        idempotency_key=payload.idempotency_key,
        state="BUILDING",
        phase="Queued",
        max_attempts=payload.max_attempts,
        parallel_tasks=payload.parallel_tasks,
        execution_backend=payload.execution_backend,
        consented_at=datetime.now(UTC),
        provider_policy=require_provider_consent(
            payload.provider_id, db=db, workspace_id=project.workspace_id
        ),
    )
    if payload.reviewer_provider_id is not None:
        selected_reviewer = policy_for(db, project.workspace_id, "REVIEWER")
        if selected_reviewer["provider_id"] != payload.reviewer_provider_id:
            raise ApiError(
                409,
                "REVIEW_PROVIDER_CHANGED",
                "Reviewer changed; refresh and review the source destination",
            )
        row.reviewer_policy = dict(selected_reviewer)
    db.add(row)
    db.flush()
    parent = (
        db.get(TeamBuild, retained_build_id) if retained_build_id else latest_build(db, plan.id)
    )
    if retained_build_id and (
        not parent
        or parent.plan_id != plan.id
        or parent.project_id != project.id
        or parent.state != "REVIEW"
        or parent.repository_id != link.repository_id
        or not parent.patch
        or not parent.base_commit
        or not parent.source_inspections
    ):
        raise ApiError(
            409,
            "RETAINED_PATCH_UNAVAILABLE",
            "Choose a retained patch from this approved plan and repository",
        )
    if parent and (parent.state != "REVIEW" or parent.repository_id != link.repository_id):
        parent = None
    reopened = bool(
        parent
        and db.scalar(
            select(TaskCriterionReview.build_id)
            .where(
                TaskCriterionReview.build_id == parent.id, TaskCriterionReview.verified.is_(False)
            )
            .limit(1)
        )
    )
    if retained_build_id and reopened:
        raise ApiError(
            409,
            "RETAINED_PATCH_REOPENED",
            "This patch has reopened criteria; start a repair mission",
        )
    queue_build(
        db,
        row,
        parent,
        link.repository_id,
        link.full_name,
        reuse=parent is not None
        and bool(parent.source_inspections)
        and not reopened
        and (
            retained_build_id is not None
            or not missing_required_guides(parent.source_inspections, parent.base_commit)
        ),
    )
    db.commit()
    return response(db, row)


@router.post(
    "/plans/{plan_id}/autopilot/{autopilot_id}/retry-review", response_model=AutopilotResponse
)
def retry_review(
    plan_id: uuid.UUID, autopilot_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> AutopilotResponse:
    plan, project = accessible_plan(db, plan_id, identity.user_id)
    from daftar_api.team_access import require_member

    require_member(db, project.workspace_id, identity.user_id, owner=True)
    db.scalar(select(Project).where(Project.id == project.id).with_for_update())
    row = db.get(MissionAutopilot, autopilot_id)
    if row is None or row.plan_id != plan_id:
        raise ApiError(404, "AUTOPILOT_NOT_FOUND", "Mission attempt was not found")
    children = attempts(db, row.id)
    build = children[-1] if children else None
    check = latest_check(db, build.id) if build else None
    review = (
        db.scalar(select(BuildAgentReview).where(BuildAgentReview.verification_id == check.id))
        if check
        else None
    )
    current_build = latest_build(db, plan_id)
    completed = bool(
        review
        and review.state == "COMPLETED"
        and review.assessment
        and review.assessment.get("verdict") == "PASS"
    )
    input_review = bool(
        review
        and review.state == "COMPLETED"
        and review.assessment
        and review.assessment.get("verdict") == "NEEDS_INPUT"
    )
    if row.state == "CHECKING" and review and (review.state in {"QUEUED", "RUNNING"} or completed):
        return response(db, row)
    if (
        row.state != "NEEDS_INPUT"
        or not build
        or not check
        or check.state != "PASSED"
        or not review
        or (review.state not in {"FAILED", "INTERRUPTED"} and not completed and not input_review)
        or not current_build
        or current_build.id != build.id
        or active_autopilot(db, project.id)
    ):
        raise ApiError(
            409, "REVIEW_RETRY_UNAVAILABLE", "Only the latest unresolved review can retry"
        )
    approved_build_context(db, plan_id, "Retry independent review of the retained patch")
    if not completed:
        if input_review and review.assessment:
            append_run_event(
                db,
                plan.run_id,
                EventType.AUTOPILOT_UPDATED,
                EventPayload(
                    plan_id=plan.id,
                    build_id=build.id,
                    verification_id=check.id,
                    autopilot_id=row.id,
                    message=(
                        "Re-review requested. Previous verdict: NEEDS_INPUT. "
                        + str(review.assessment.get("summary", ""))
                        + " Remaining: "
                        + "; ".join(review.assessment.get("remaining_requirements", []))
                    )[:4000],
                ),
            )
        review.state, review.assessment, review.error_message = "QUEUED", None, None
        review.lease_token, review.lease_until = None, None
    transition(
        db,
        row,
        "CHECKING",
        "Refreshing task evidence from completed review"
        if completed
        else "Retrying independent review with retained check evidence",
    )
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
