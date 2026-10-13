from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, selectinload

from daftar_api import __version__
from daftar_api.db import SessionLocal, get_db
from daftar_api.domain import AgentRole, AgentStatus
from daftar_api.errors import ApiError
from daftar_api.events import stream_run_events
from daftar_api.missions import (
    cancel_mission,
    create_mission,
    get_run_or_404,
    list_project_runs,
    run_snapshot,
)
from daftar_api.models import LOCAL_WORKSPACE_ID, Agent, Project
from daftar_api.schemas import (
    AgentResponse,
    AgentRosterResponse,
    ApprovalDecisionRequest,
    ApprovalResponse,
    ContractNotImplementedResponse,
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

router = APIRouter(prefix="/api/v1")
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


def agent_response(agent: Agent) -> AgentResponse:
    effective_status = AgentStatus.IDLE if agent.enabled else AgentStatus.NOT_ACTIVATED
    return AgentResponse.model_validate(
        {
            "id": agent.id,
            "project_id": agent.project_id,
            "role": agent.role,
            "display_name": agent.display_name,
            "persona_version": agent.persona_version,
            "enabled": agent.enabled,
            "status": effective_status,
            "active_run_id": None,
            "last_event": None,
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
def create_project(payload: ProjectCreate, db: DbSession) -> Project:
    project = Project(
        workspace_id=LOCAL_WORKSPACE_ID,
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
    db.commit()
    db.refresh(project)
    return project


@router.get("/projects", response_model=ProjectListResponse, tags=["projects"])
def list_projects(db: DbSession) -> ProjectListResponse:
    projects = db.scalars(select(Project).order_by(Project.created_at, Project.id)).all()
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
        agents=[agent_response(agent) for agent in project.agents],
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
        agents=[agent_response(agent) for agent in project.agents],
    )


def phase_b_not_implemented() -> None:
    raise ApiError(501, "PHASE_B_NOT_IMPLEMENTED", "This endpoint is contracted for Phase B")


phase_b_responses: dict[int | str, dict[str, Any]] = {
    501: {"model": ContractNotImplementedResponse}
}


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
    },
    tags=["missions"],
    summary="Create and enqueue a mission",
)
def create_run(
    project_id: uuid.UUID,
    payload: RunCreate,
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
    responses=phase_b_responses,
    tags=["phase-b-contracts"],
    summary="Get plan history (Phase B contract)",
)
def get_plans_contract(run_id: uuid.UUID) -> None:
    del run_id
    phase_b_not_implemented()


@router.get(
    "/runs/{run_id}/events",
    response_class=StreamingResponse,
    responses={
        200: {
            "description": "Server-sent EventEnvelope messages; event id equals run_seq",
            "content": {"text/event-stream": {}},
        },
        400: {"model": ErrorEnvelope},
        404: {"model": ErrorEnvelope},
    },
    tags=["events"],
    summary="Replay and stream mission events",
)
async def get_events(
    run_id: uuid.UUID,
    request: Request,
    last_event_id: Annotated[int | None, Header(alias="Last-Event-ID", ge=0)] = None,
    after_seq: Annotated[int | None, Query(ge=0)] = None,
) -> StreamingResponse:
    # Do not retain a request-scoped database connection for the lifetime of the stream.
    with SessionLocal() as db:
        get_run_or_404(db, run_id)
    if last_event_id is not None and after_seq is not None and last_event_id != after_seq:
        raise ApiError(
            400,
            "EVENT_CURSOR_CONFLICT",
            "Last-Event-ID and after_seq must match when both are supplied",
        )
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
    responses=phase_b_responses,
    tags=["phase-b-contracts"],
    summary="Resolve a pending approval (Phase B contract)",
)
def decide_approval_contract(
    approval_id: uuid.UUID,
    payload: ApprovalDecisionRequest,
    idempotency_key: Annotated[str, Header(alias="Idempotency-Key")],
) -> None:
    del approval_id, payload, idempotency_key
    phase_b_not_implemented()


@router.post(
    "/runs/{run_id}/cancel",
    response_model=RunSnapshotResponse,
    responses={404: {"model": ErrorEnvelope}, 409: {"model": ErrorEnvelope}},
    tags=["missions"],
    summary="Cancel a nonterminal mission",
)
def cancel_run(run_id: uuid.UUID, db: DbSession) -> RunSnapshotResponse:
    with db.begin():
        run, _changed = cancel_mission(db, run_id)
        snapshot = run_snapshot(db, run)
    return snapshot
