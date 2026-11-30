from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from daftar_api.config import Settings
from daftar_api.domain import (
    AgentRole,
    AgentStatus,
    ApprovalDecision,
    ApprovalState,
    EventType,
    JobKind,
    JobState,
    RunState,
)
from daftar_api.errors import ApiError
from daftar_api.events import append_run_event
from daftar_api.job_queue import complete_job, lock_owned_job
from daftar_api.missions import check_hosted_planning_capacity, get_run_or_404, transition_run
from daftar_api.models import Agent, Approval, Job, Plan, PlanTask, Run, RunEvent
from daftar_api.planning import PlanningArtifact, ProductPlan
from daftar_api.schemas import (
    ApprovalDecisionRequest,
    EventPayload,
    PlanHistoryResponse,
    PlanResponse,
)


def _agent_for_role(db: Session, run: Run, role: AgentRole) -> Agent:
    agent = db.scalar(
        select(Agent).where(Agent.project_id == run.project_id, Agent.role == role.value)
    )
    if agent is None or not agent.enabled:
        raise ApiError(409, "AGENT_UNAVAILABLE", f"{role.value} agent is not enabled")
    return agent


def _latest_agent_status(db: Session, run_id: uuid.UUID, agent_id: uuid.UUID) -> AgentStatus:
    event = db.scalar(
        select(RunEvent)
        .where(
            RunEvent.run_id == run_id,
            RunEvent.agent_id == agent_id,
            RunEvent.event_type == EventType.AGENT_STATUS_CHANGED.value,
        )
        .order_by(RunEvent.run_seq.desc())
        .limit(1)
    )
    if event is None:
        return AgentStatus.IDLE
    return AgentStatus(event.payload["status"])


def begin_planning(
    db: Session,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
) -> Run:
    job = lock_owned_job(db, job_id, worker_id, lease_token)
    run = get_run_or_404(db, job.run_id, for_update=True)
    state = RunState(run.state)
    if state == RunState.QUEUED:
        return transition_run(db, run, RunState.PLANNING)
    if state == RunState.PLANNING:
        return run
    raise ApiError(409, "RUN_NOT_PLANNABLE", f"Mission in {state.value} cannot be planned")


def record_agent_started(
    db: Session,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
    role: AgentRole,
    activity: str,
) -> None:
    job = lock_owned_job(db, job_id, worker_id, lease_token)
    run = get_run_or_404(db, job.run_id, for_update=True)
    if RunState(run.state) != RunState.PLANNING:
        raise ApiError(409, "RUN_NOT_PLANNING", "Mission is no longer planning")
    agent = _agent_for_role(db, run, role)
    previous_status = _latest_agent_status(db, run.id, agent.id)
    selection = (run.provider_policies or {}).get(role.value, {})
    append_run_event(
        db,
        run.id,
        EventType.AGENT_STARTED,
        EventPayload(
            role=role,
            activity=activity,
            status=AgentStatus.ACTIVE,
            provider_id=selection.get("provider_id"),
            model=selection.get("model"),
        ),
        agent_id=agent.id,
    )
    append_run_event(
        db,
        run.id,
        EventType.AGENT_STATUS_CHANGED,
        EventPayload(
            role=role,
            activity=activity,
            previous_status=previous_status,
            status=AgentStatus.ACTIVE,
            provider_id=selection.get("provider_id"),
            model=selection.get("model"),
        ),
        agent_id=agent.id,
    )


def record_agent_stopped(
    db: Session,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
    role: AgentRole,
    activity: str,
    *,
    failed: bool,
) -> None:
    job = lock_owned_job(db, job_id, worker_id, lease_token)
    run = get_run_or_404(db, job.run_id, for_update=True)
    if RunState(run.state) != RunState.PLANNING:
        raise ApiError(409, "RUN_NOT_PLANNING", "Mission is no longer planning")
    agent = _agent_for_role(db, run, role)
    status = AgentStatus.ERROR if failed else AgentStatus.IDLE
    selection = (run.provider_policies or {}).get(role.value, {})
    append_run_event(
        db,
        run.id,
        EventType.AGENT_STATUS_CHANGED,
        EventPayload(
            role=role,
            activity=activity,
            previous_status=AgentStatus.ACTIVE,
            status=status,
            provider_id=selection.get("provider_id"),
            model=selection.get("model"),
        ),
        agent_id=agent.id,
    )
    append_run_event(
        db,
        run.id,
        EventType.AGENT_STOPPED,
        EventPayload(
            role=role,
            activity=activity,
            status=status,
            provider_id=selection.get("provider_id"),
            model=selection.get("model"),
        ),
        agent_id=agent.id,
    )


def close_orphaned_agent_activity(
    db: Session,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
) -> None:
    job = lock_owned_job(db, job_id, worker_id, lease_token)
    run = get_run_or_404(db, job.run_id, for_update=True)
    agents = list(
        db.scalars(
            select(Agent).where(
                Agent.project_id == run.project_id,
                Agent.role.in_([AgentRole.MANAGER.value, AgentRole.PRODUCT_MANAGER.value]),
            )
        ).all()
    )
    for agent in agents:
        latest = db.scalar(
            select(RunEvent)
            .where(
                RunEvent.run_id == run.id,
                RunEvent.agent_id == agent.id,
                RunEvent.event_type == EventType.AGENT_STATUS_CHANGED.value,
            )
            .order_by(RunEvent.run_seq.desc())
            .limit(1)
        )
        if latest is None or latest.payload.get("status") != AgentStatus.ACTIVE.value:
            continue
        role = AgentRole(agent.role)
        activity = str(latest.payload.get("activity") or "planning")
        append_run_event(
            db,
            run.id,
            EventType.AGENT_STATUS_CHANGED,
            EventPayload(
                role=role,
                activity=activity,
                previous_status=AgentStatus.ACTIVE,
                status=AgentStatus.ERROR,
                message="Previous worker lease expired; activity was interrupted",
            ),
            agent_id=agent.id,
        )
        append_run_event(
            db,
            run.id,
            EventType.AGENT_STOPPED,
            EventPayload(
                role=role,
                activity=activity,
                status=AgentStatus.ERROR,
                message="Recovered after worker lease expiry",
            ),
            agent_id=agent.id,
        )


def latest_plan_context(
    db: Session, run_id: uuid.UUID
) -> tuple[int, ProductPlan | None, str | None]:
    plan = db.scalar(
        select(Plan).where(Plan.run_id == run_id).order_by(Plan.version.desc()).limit(1)
    )
    if plan is None:
        return 1, None, None
    artifact = PlanningArtifact.model_validate(plan.structured_spec)
    approval = db.scalar(select(Approval).where(Approval.plan_id == plan.id))
    feedback = (
        approval.feedback
        if approval is not None and approval.decision == ApprovalDecision.REQUEST_CHANGES.value
        else None
    )
    return plan.version + 1, artifact.product_plan, feedback


def persist_planning_result(
    db: Session,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
    artifact: PlanningArtifact,
    expected_version: int,
) -> Plan:
    job = lock_owned_job(db, job_id, worker_id, lease_token)
    run = get_run_or_404(db, job.run_id, for_update=True)
    if RunState(run.state) != RunState.PLANNING:
        raise ApiError(409, "RUN_NOT_PLANNING", "Mission is no longer planning")
    latest_version = db.scalar(select(func.max(Plan.version)).where(Plan.run_id == run.id)) or 0
    if expected_version != latest_version + 1:
        raise ApiError(409, "PLAN_VERSION_CONFLICT", "Plan version is no longer current")

    plan = Plan(
        run_id=run.id,
        version=expected_version,
        summary=artifact.product_plan.summary,
        structured_spec=artifact.model_dump(mode="json"),
    )
    db.add(plan)
    db.flush()
    for task in artifact.product_plan.tasks:
        db.add(
            PlanTask(
                plan_id=plan.id,
                ordinal=task.ordinal,
                title=task.title,
                description=task.description,
                assignee_role=task.assignee_role.value,
                acceptance_criteria=task.acceptance_criteria,
            )
        )
    approval = Approval(run_id=run.id, plan_id=plan.id)
    db.add(approval)
    db.flush()
    transition_run(db, run, RunState.AWAITING_APPROVAL)
    append_run_event(
        db,
        run.id,
        EventType.PLAN_PROPOSED,
        EventPayload(plan_id=plan.id, plan_version=plan.version),
    )
    append_run_event(
        db,
        run.id,
        EventType.APPROVAL_REQUESTED,
        EventPayload(
            plan_id=plan.id,
            plan_version=plan.version,
            approval_id=approval.id,
        ),
    )
    complete_job(db, job.id, worker_id, lease_token)
    db.flush()
    return plan


def list_plan_history(db: Session, run_id: uuid.UUID) -> PlanHistoryResponse:
    get_run_or_404(db, run_id)
    plans = list(
        db.scalars(
            select(Plan)
            .where(Plan.run_id == run_id)
            .options(selectinload(Plan.tasks))
            .order_by(Plan.version)
        ).all()
    )
    return PlanHistoryResponse(
        run_id=run_id,
        current_version=plans[-1].version if plans else None,
        items=[PlanResponse.model_validate(plan) for plan in plans],
    )


def decide_approval(
    db: Session,
    approval_id: uuid.UUID,
    payload: ApprovalDecisionRequest,
    idempotency_key: str,
    settings: Settings,
    *,
    actor_id: uuid.UUID | None = None,
) -> Approval:
    approval = db.scalar(select(Approval).where(Approval.id == approval_id).with_for_update())
    if approval is None:
        raise ApiError(404, "APPROVAL_NOT_FOUND", "Approval was not found")
    plan = db.scalar(select(Plan).where(Plan.id == approval.plan_id))
    assert plan is not None

    if approval.state == ApprovalState.RESOLVED.value:
        if approval.decision_idempotency_key == idempotency_key:
            if (
                approval.decision == payload.decision.value
                and approval.feedback == payload.feedback
                and plan.version == payload.expected_plan_version
                and approval.decided_by_user_id == actor_id
            ):
                return approval
            raise ApiError(
                409,
                "IDEMPOTENCY_KEY_REUSED",
                "Idempotency key was already used with different decision content",
            )
        raise ApiError(409, "APPROVAL_ALREADY_RESOLVED", "Approval was already resolved")

    reused = db.scalar(
        select(Approval).where(
            Approval.run_id == approval.run_id,
            Approval.decision_idempotency_key == idempotency_key,
            Approval.id != approval.id,
        )
    )
    if reused is not None:
        raise ApiError(409, "IDEMPOTENCY_KEY_REUSED", "Idempotency key was already used")
    if plan.version != payload.expected_plan_version:
        raise ApiError(409, "STALE_PLAN_VERSION", "Approval targets a stale plan version")

    run = get_run_or_404(db, approval.run_id, for_update=True)
    if RunState(run.state) != RunState.AWAITING_APPROVAL:
        raise ApiError(409, "RUN_NOT_AWAITING_APPROVAL", "Mission is not awaiting approval")
    if payload.decision == ApprovalDecision.REQUEST_CHANGES:
        if plan.version > settings.max_plan_revisions:
            raise ApiError(409, "REVISION_LIMIT_REACHED", "Maximum plan revisions reached")
        if settings.deployment_mode == "hosted":
            check_hosted_planning_capacity(db, run.project.workspace_id)

    approval.state = ApprovalState.RESOLVED.value
    approval.decision = payload.decision.value
    approval.feedback = payload.feedback
    approval.decision_idempotency_key = idempotency_key
    approval.decided_at = datetime.now(UTC)
    approval.decided_by_user_id = actor_id
    append_run_event(
        db,
        run.id,
        EventType.APPROVAL_RESOLVED,
        EventPayload(
            plan_id=plan.id,
            plan_version=plan.version,
            approval_id=approval.id,
            decision=payload.decision,
        ),
    )

    if payload.decision == ApprovalDecision.APPROVE:
        transition_run(db, run, RunState.PLAN_APPROVED)
    elif payload.decision == ApprovalDecision.REJECT:
        transition_run(db, run, RunState.REJECTED)
    else:
        transition_run(db, run, RunState.QUEUED, EventType.RUN_QUEUED)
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
    return approval
