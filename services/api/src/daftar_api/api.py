from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Annotated

from daftar_worker.checkpoints import finalize_terminal_checkpoint
from fastapi import APIRouter, Depends, Header, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from daftar_api import __version__
from daftar_api.agent_activity import operational_agent
from daftar_api.config import get_settings
from daftar_api.db import SessionLocal, get_db
from daftar_api.domain import AgentRole, AgentStatus, ApprovalDecision, JobState, RunState
from daftar_api.errors import ApiError
from daftar_api.events import event_envelope, stream_run_events
from daftar_api.missions import (
    cancel_mission,
    create_mission,
    get_run_or_404,
    list_project_runs,
    run_snapshot,
)
from daftar_api.models import (
    LOCAL_WORKSPACE_ID,
    Agent,
    Job,
    Project,
    ProjectParticipant,
    Run,
    RunEvent,
)
from daftar_api.planning_service import decide_approval, list_plan_history
from daftar_api.schemas import (
    AgentResponse,
    AgentRosterResponse,
    ApprovalDecisionRequest,
    ApprovalResponse,
    ErrorEnvelope,
    HealthResponse,
    PlanHistoryResponse,
    ProjectCreate,
    ProjectDetailResponse,
    ProjectListResponse,
    ProjectResponse,
    RunCreate,
    RunListResponse,
    RunResponse,
    RunSnapshotResponse,
)
from daftar_api.team_access import authorize_project_request, authorize_workspace_write

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1", dependencies=[Depends(authorize_project_request)])
DbSession = Annotated[Session, Depends(get_db)]

AGENT_SEED = (
    (AgentRole.MANAGER, "Manager", True),
    (AgentRole.PRODUCT_MANAGER, "Product Manager", True),
    (AgentRole.ENGINEER, "Engineer", False),
    (AgentRole.REVIEWER, "Reviewer", False),
)


def get_project_or_404(db: Session, project_id: uuid.UUID) -> Project:
    project = db.scalar(
        select(Project).where(Project.id == project_id).options(selectinload(Project.agents))
    )
    if project is None:
        raise ApiError(404, "PROJECT_NOT_FOUND", "Project was not found")
    return project


def agent_responses(db: Session, agents: list[Agent]) -> list[AgentResponse]:
    if not agents:
        return []
    latest_events = list(
        db.scalars(
            select(RunEvent)
            .where(RunEvent.agent_id.in_([agent.id for agent in agents]))
            .order_by(RunEvent.agent_id, RunEvent.occurred_at.desc(), RunEvent.run_seq.desc())
            .ext(distinct_on(RunEvent.agent_id))
        ).all()
    )
    event_by_agent = {event.agent_id: event for event in latest_events}
    active_run_ids = set(
        db.scalars(
            select(Run.id)
            .join(Job, Job.run_id == Run.id)
            .where(
                Run.id.in_([event.run_id for event in latest_events]),
                Run.state == RunState.PLANNING.value,
                Job.state == JobState.RUNNING.value,
                Job.lease_until > datetime.now(UTC),
            )
        ).all()
    )
    return [
        operational_agent(db, agent)
        or agent_response(agent, event_by_agent.get(agent.id), active_run_ids)
        for agent in agents
    ]


def agent_response(
    agent: Agent, latest_event: RunEvent | None, active_run_ids: set[uuid.UUID]
) -> AgentResponse:
    effective_status = AgentStatus.IDLE if agent.enabled else AgentStatus.NOT_ACTIVATED
    active_run_id: uuid.UUID | None = None
    if agent.enabled and latest_event is not None:
        reported = latest_event.payload.get("status")
        if reported == AgentStatus.ACTIVE.value and latest_event.run_id in active_run_ids:
            effective_status = AgentStatus.ACTIVE
            active_run_id = latest_event.run_id
        elif reported == AgentStatus.ERROR.value:
            effective_status = AgentStatus.ERROR
    return AgentResponse.model_validate(
        {
            "id": agent.id,
            "project_id": agent.project_id,
            "role": agent.role,
            "display_name": agent.display_name,
            "persona_version": agent.persona_version,
            "enabled": agent.enabled,
            "status": effective_status,
            "active_run_id": active_run_id,
            "provider_id": latest_event.payload.get("provider_id") if latest_event else None,
            "model": latest_event.payload.get("model") if latest_event else None,
            "last_event": event_envelope(latest_event) if latest_event is not None else None,
            "created_at": agent.created_at,
        }
    )


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={503: {"model": ErrorEnvelope}},
    tags=["system"],
)
def health(db: DbSession) -> HealthResponse:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise ApiError(503, "DATABASE_UNAVAILABLE", "Database is not reachable") from exc
    return HealthResponse(status="ok", database="reachable", version=__version__)


@router.post(
    "/projects",
    response_model=ProjectResponse,
    status_code=status.HTTP_201_CREATED,
    responses={422: {"model": ErrorEnvelope}},
    tags=["projects"],
)
def create_project(payload: ProjectCreate, request: Request, db: DbSession) -> Project:
    identity = authorize_workspace_write(db, request)
    project = Project(
        workspace_id=getattr(request.state, "workspace_id", LOCAL_WORKSPACE_ID),
        name=payload.name,
        description=payload.description or None,
    )
    for role, display_name, enabled in AGENT_SEED:
        project.agents.append(
            Agent(
                role=role.value,
                display_name=display_name,
                persona_version="v1",
                enabled=enabled,
            )
        )
    db.add(project)
    db.flush()
    if identity is not None:
        db.add(
            ProjectParticipant(
                project_id=project.id, workspace_id=project.workspace_id, user_id=identity.user_id
            )
        )
    db.commit()
    db.refresh(project)
    return project


@router.get("/projects", response_model=ProjectListResponse, tags=["projects"])
def list_projects(request: Request, db: DbSession) -> ProjectListResponse:
    workspace_id = getattr(request.state, "workspace_id", LOCAL_WORKSPACE_ID)
    projects = db.scalars(
        select(Project)
        .where(Project.workspace_id == workspace_id)
        .order_by(Project.created_at, Project.id)
    ).all()
    return ProjectListResponse(items=[ProjectResponse.model_validate(item) for item in projects])


@router.get(
    "/projects/{project_id}",
    response_model=ProjectDetailResponse,
    responses={404: {"model": ErrorEnvelope}},
    tags=["projects"],
)
def project_detail(project_id: uuid.UUID, db: DbSession) -> ProjectDetailResponse:
    project = get_project_or_404(db, project_id)
    return ProjectDetailResponse(
        project=ProjectResponse.model_validate(project),
        agents=agent_responses(db, project.agents),
    )


@router.get(
    "/projects/{project_id}/agents",
    response_model=AgentRosterResponse,
    responses={404: {"model": ErrorEnvelope}},
    tags=["agents"],
)
def agent_roster(project_id: uuid.UUID, db: DbSession) -> AgentRosterResponse:
    project = get_project_or_404(db, project_id)
    return AgentRosterResponse(
        project_id=project.id,
        agents=agent_responses(db, project.agents),
    )


@router.get(
    "/projects/{project_id}/runs",
    response_model=RunListResponse,
    responses={404: {"model": ErrorEnvelope}},
    tags=["missions"],
    summary="List project missions",
)
def list_runs(project_id: uuid.UUID, db: DbSession) -> RunListResponse:
    runs = list_project_runs(db, project_id)
    return RunListResponse(
        project_id=project_id,
        items=[RunResponse.model_validate(run) for run in runs],
    )


@router.post(
    "/projects/{project_id}/runs",
    response_model=RunSnapshotResponse,
    status_code=201,
    responses={
        200: {"model": RunSnapshotResponse, "description": "Idempotent replay"},
        404: {"model": ErrorEnvelope},
        409: {"model": ErrorEnvelope},
        429: {"model": ErrorEnvelope, "description": "Workspace planning queue is full"},
    },
    tags=["missions"],
    summary="Create and enqueue a mission",
)
def create_run(
    project_id: uuid.UUID,
    payload: RunCreate,
    request: Request,
    response: Response,
    db: DbSession,
    idempotency_key: Annotated[
        str,
        Header(
            alias="Idempotency-Key",
            min_length=1,
            max_length=200,
            pattern=r"\S(?:.*\S)?",
        ),
    ],
) -> RunSnapshotResponse:
    with db.begin():
        authorize_workspace_write(db, request, admitting_planning_work=True)
        run, created = create_mission(db, project_id, payload, idempotency_key)
        snapshot = run_snapshot(db, run)
    response.status_code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
    return snapshot


@router.get(
    "/runs/{run_id}",
    response_model=RunSnapshotResponse,
    responses={404: {"model": ErrorEnvelope}},
    tags=["missions"],
    summary="Get a mission snapshot",
)
def get_run(run_id: uuid.UUID, db: DbSession) -> RunSnapshotResponse:
    return run_snapshot(db, get_run_or_404(db, run_id))


@router.get(
    "/runs/{run_id}/plans",
    response_model=PlanHistoryResponse,
    responses={404: {"model": ErrorEnvelope}},
    tags=["plans"],
    summary="Get immutable plan history",
)
def get_plans(run_id: uuid.UUID, db: DbSession) -> PlanHistoryResponse:
    return list_plan_history(db, run_id)


@router.get(
    "/runs/{run_id}/events",
    response_class=StreamingResponse,
    responses={
        200: {
            "description": "Server-sent EventEnvelope messages; event id equals run_seq",
            "content": {"text/event-stream": {}},
        },
        404: {"model": ErrorEnvelope},
    },
    tags=["events"],
    summary="Replay and stream mission events",
)
def get_events(
    run_id: uuid.UUID,
    request: Request,
    last_event_id: Annotated[int | None, Header(alias="Last-Event-ID", ge=0)] = None,
    after_seq: Annotated[int | None, Query(ge=0)] = None,
) -> StreamingResponse:
    # Do not retain a request-scoped database connection for the lifetime of the stream.
    with SessionLocal() as db:
        get_run_or_404(db, run_id)
    # Native EventSource reconnects to the original URL while advancing this header.
    # The reconnect header is therefore authoritative over a stale query cursor.
    cursor = last_event_id if last_event_id is not None else (after_seq or 0)
    return StreamingResponse(
        stream_run_events(request, run_id, cursor),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@router.post(
    "/approvals/{approval_id}/decisions",
    response_model=ApprovalResponse,
    responses={
        404: {"model": ErrorEnvelope},
        409: {"model": ErrorEnvelope},
        429: {"model": ErrorEnvelope, "description": "Workspace planning queue is full"},
    },
    tags=["approvals"],
    summary="Resolve a pending plan approval",
)
def decide_approval_route(
    approval_id: uuid.UUID,
    payload: ApprovalDecisionRequest,
    request: Request,
    db: DbSession,
    idempotency_key: Annotated[
        str,
        Header(alias="Idempotency-Key", min_length=1, max_length=200, pattern=r"\S(?:.*\S)?"),
    ],
) -> ApprovalResponse:
    with db.begin():
        identity = authorize_workspace_write(
            db,
            request,
            admitting_planning_work=payload.decision == ApprovalDecision.REQUEST_CHANGES,
        )
        approval = decide_approval(
            db,
            approval_id,
            payload,
            idempotency_key,
            get_settings(),
            actor_id=identity.user_id if identity else None,
        )
        response = ApprovalResponse.model_validate(approval)
    if payload.decision != "request_changes":
        try:
            finalized = finalize_terminal_checkpoint(
                response.run_id,
                payload.decision,
                payload.expected_plan_version,
                get_settings(),
            )
            if not finalized:
                logger.warning(
                    "Terminal graph checkpoint could not be reconciled for run %s", response.run_id
                )
        except Exception:
            logger.exception(
                "Terminal graph checkpoint reconciliation failed for run %s; "
                "domain decision is committed",
                response.run_id,
            )
    return response


@router.post(
    "/runs/{run_id}/cancel",
    response_model=RunSnapshotResponse,
    responses={404: {"model": ErrorEnvelope}, 409: {"model": ErrorEnvelope}},
    tags=["missions"],
    summary="Cancel a nonterminal mission",
)
def cancel_run(run_id: uuid.UUID, request: Request, db: DbSession) -> RunSnapshotResponse:
    with db.begin():
        authorize_workspace_write(db, request)
        run, _changed = cancel_mission(db, run_id)
        snapshot = run_snapshot(db, run)
    return snapshot
