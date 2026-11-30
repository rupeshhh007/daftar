from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session, selectinload

from daftar_api.config import get_settings
from daftar_api.domain import EventType, JobKind, JobState, RunState
from daftar_api.errors import ApiError
from daftar_api.events import append_run_event
from daftar_api.models import Approval, Job, Plan, Project, Run
from daftar_api.schemas import (
    ApprovalResponse,
    EventPayload,
    PlanResponse,
    RunCreate,
    RunResponse,
    RunSnapshotResponse,
)

NONTERMINAL_RUN_STATES = {
    RunState.CREATED,
    RunState.QUEUED,
    RunState.PLANNING,
    RunState.AWAITING_APPROVAL,
}
HOSTED_PLANNING_LIMIT = 8


def check_hosted_planning_capacity(db: Session, workspace_id: uuid.UUID) -> None:
    """Check capacity while the caller holds the workspace's admission lock."""
    active = db.scalars(
        select(Run.id)
        .join(Project, Project.id == Run.project_id)
        .where(
            Project.workspace_id == workspace_id,
            Run.state.in_([RunState.CREATED.value, RunState.QUEUED.value, RunState.PLANNING.value]),
        )
        .limit(HOSTED_PLANNING_LIMIT)
    ).all()
    if len(active) >= HOSTED_PLANNING_LIMIT:
        raise ApiError(
            429,
            "PLANNING_QUEUE_FULL",
            "This workspace's planning queue is full. Try again once a mission leaves planning.",
        )


ALLOWED_RUN_TRANSITIONS: dict[RunState, set[RunState]] = {
    RunState.CREATED: {RunState.QUEUED, RunState.CANCELLED},
    RunState.QUEUED: {RunState.PLANNING, RunState.CANCELLED, RunState.FAILED},
    RunState.PLANNING: {
        RunState.QUEUED,
        RunState.AWAITING_APPROVAL,
        RunState.CANCELLED,
        RunState.FAILED,
    },
    RunState.AWAITING_APPROVAL: {
        RunState.QUEUED,
        RunState.PLAN_APPROVED,
        RunState.REJECTED,
        RunState.CANCELLED,
    },
    RunState.PLAN_APPROVED: set(),
    RunState.REJECTED: set(),
    RunState.CANCELLED: set(),
    RunState.FAILED: set(),
}


def get_run_or_404(db: Session, run_id: uuid.UUID, *, for_update: bool = False) -> Run:
    statement = select(Run).where(Run.id == run_id)
    if for_update:
        statement = statement.with_for_update()
    run = db.scalar(statement)
    if run is None:
        raise ApiError(404, "RUN_NOT_FOUND", "Mission was not found")
    return run


def _same_create_request(run: Run, payload: RunCreate) -> bool:
    return run.request_text == payload.request_text and run.title == (payload.title or None)


def create_mission(
    db: Session,
    project_id: uuid.UUID,
    payload: RunCreate,
    idempotency_key: str,
) -> tuple[Run, bool]:
    project = db.get(Project, project_id)
    if project is None:
        raise ApiError(404, "PROJECT_NOT_FOUND", "Project was not found")

    from daftar_api.provider_accounts import planning_policies

    existing = db.scalar(
        select(Run).where(
            Run.project_id == project_id,
            Run.idempotency_key == idempotency_key,
        )
    )
    if existing is not None:
        if not _same_create_request(existing, payload):
            raise ApiError(
                409,
                "IDEMPOTENCY_KEY_REUSED",
                "Idempotency key was already used with different mission content",
            )
        return existing, False

    if get_settings().deployment_mode == "hosted":
        check_hosted_planning_capacity(db, project.workspace_id)

    run_id = uuid.uuid4()
    inserted_id = db.scalar(
        insert(Run)
        .values(
            id=run_id,
            project_id=project_id,
            request_text=payload.request_text,
            provider_policies=planning_policies(db, project.workspace_id),
            title=payload.title or None,
            state=RunState.CREATED.value,
            next_seq=1,
            idempotency_key=idempotency_key,
        )
        .on_conflict_do_nothing(constraint="uq_runs_project_idempotency")
        .returning(Run.id)
    )

    if inserted_id is None:
        existing = db.scalar(
            select(Run).where(
                Run.project_id == project_id,
                Run.idempotency_key == idempotency_key,
            )
        )
        if existing is None:
            raise RuntimeError("Idempotent mission insert conflicted without an existing mission")
        if not _same_create_request(existing, payload):
            raise ApiError(
                409,
                "IDEMPOTENCY_KEY_REUSED",
                "Idempotency key was already used with different mission content",
            )
        return existing, False

    run = get_run_or_404(db, inserted_id, for_update=True)
    append_run_event(
        db,
        run.id,
        EventType.RUN_CREATED,
        EventPayload(state=RunState.CREATED),
    )
    transition_run(
        db,
        run,
        RunState.QUEUED,
        EventType.RUN_QUEUED,
    )
    db.add(
        Job(
            run_id=run.id,
            job_kind=JobKind.PLAN_RUN.value,
            state=JobState.QUEUED.value,
            attempts=0,
            max_attempts=3,
        )
    )
    db.flush()
    return run, True


def transition_run(
    db: Session,
    run: Run,
    target: RunState,
    event_type: EventType = EventType.RUN_STATE_CHANGED,
    *,
    error_code: str | None = None,
    message: str | None = None,
) -> Run:
    locked_run = get_run_or_404(db, run.id, for_update=True)
    current = RunState(locked_run.state)
    if target not in ALLOWED_RUN_TRANSITIONS[current]:
        raise ApiError(
            409,
            "INVALID_RUN_TRANSITION",
            f"Mission cannot transition from {current.value} to {target.value}",
        )

    locked_run.state = target.value
    locked_run.error_code = error_code
    append_run_event(
        db,
        locked_run.id,
        event_type,
        EventPayload(
            previous_state=current,
            state=target,
            error_code=error_code,
            message=message,
        ),
    )
    return locked_run


def cancel_mission(db: Session, run_id: uuid.UUID) -> tuple[Run, bool]:
    jobs = list(
        db.scalars(select(Job).where(Job.run_id == run_id).order_by(Job.id).with_for_update()).all()
    )
    run = get_run_or_404(db, run_id, for_update=True)
    current = RunState(run.state)
    if current == RunState.CANCELLED:
        return run, False
    if current not in NONTERMINAL_RUN_STATES:
        raise ApiError(
            409,
            "INVALID_RUN_TRANSITION",
            f"Mission cannot transition from {current.value} to {RunState.CANCELLED.value}",
        )

    for job in jobs:
        if job.state in {JobState.QUEUED.value, JobState.RUNNING.value}:
            job.state = JobState.CANCELLED.value
            job.lease_until = None
            job.lease_owner = None
            job.lease_token = None
            job.last_error = "Mission cancelled"

    return (
        transition_run(db, run, RunState.CANCELLED, EventType.RUN_CANCELLED),
        True,
    )


def list_project_runs(db: Session, project_id: uuid.UUID) -> list[Run]:
    if db.get(Project, project_id) is None:
        raise ApiError(404, "PROJECT_NOT_FOUND", "Project was not found")
    return list(
        db.scalars(
            select(Run)
            .where(Run.project_id == project_id)
            .order_by(Run.created_at.desc(), Run.id.desc())
        ).all()
    )


def run_snapshot(db: Session, run: Run) -> RunSnapshotResponse:
    current_plan = db.scalar(
        select(Plan)
        .where(Plan.run_id == run.id)
        .options(selectinload(Plan.tasks))
        .order_by(Plan.version.desc())
        .limit(1)
    )
    pending_approval = None
    if RunState(run.state) == RunState.AWAITING_APPROVAL:
        pending_approval = db.scalar(
            select(Approval).where(Approval.run_id == run.id, Approval.state == "PENDING")
        )
    return RunSnapshotResponse(
        run=RunResponse.model_validate(run),
        current_plan=PlanResponse.model_validate(current_plan) if current_plan else None,
        pending_approval=(
            ApprovalResponse.model_validate(pending_approval) if pending_approval else None
        ),
    )
