"""Public projections and cancellation of durable engineering specialists."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from daftar_api.models import BuildTaskExecution, TeamBuild
from daftar_api.schemas import ApiModel


class BuildTaskResponse(ApiModel):
    id: uuid.UUID
    task_id: uuid.UUID
    ordinal: int
    title: str
    state: str
    active: bool
    dependencies: list[int]
    read_paths: list[str]
    write_paths: list[str]
    summary: str | None
    error_message: str | None


def task_executions(
    db: Session, build_id: uuid.UUID, *, _visited: frozenset[uuid.UUID] = frozenset()
) -> list[BuildTaskResponse]:
    if build_id in _visited or len(_visited) >= 16:
        return []
    rows = db.scalars(
        select(BuildTaskExecution)
        .where(BuildTaskExecution.build_id == build_id)
        .order_by(BuildTaskExecution.ordinal)
    ).all()
    if not rows:
        build = db.get(TeamBuild, build_id)
        parent = (
            db.get(TeamBuild, build.parent_build_id) if build and build.parent_build_id else None
        )
        if (
            build
            and parent
            and build.state == "REVIEW"
            and build.source_inspections
            and build.plan_id == parent.plan_id
            and build.project_id == parent.project_id
            and build.repository_id == parent.repository_id
            and build.base_commit == parent.base_commit
            and build.patch == parent.patch
            and build.source_inspections == parent.source_inspections
        ):
            # Fresh checks of an unchanged retained patch are not fresh agent work.
            retained = task_executions(db, parent.id, _visited=_visited | {build_id})
            return [
                task.model_copy(
                    update={
                        "active": False,
                        "summary": "Retained proposal. " + (task.summary or ""),
                    }
                )
                for task in retained
            ]
    return [
        BuildTaskResponse(
            id=row.id,
            task_id=row.task_id,
            ordinal=row.ordinal,
            title=row.title,
            state=row.state,
            active=row.state in {"SELECTING", "RUNNING"}
            and bool(row.lease_until and row.lease_until > datetime.now(UTC)),
            dependencies=row.dependencies,
            read_paths=row.read_paths,
            write_paths=row.write_paths,
            summary=row.summary,
            error_message=row.error_message,
        )
        for row in rows
    ]


def stop_task_executions(db: Session, build_id: uuid.UUID, state: str = "CANCELLED") -> None:
    for row in db.scalars(
        select(BuildTaskExecution)
        .where(
            BuildTaskExecution.build_id == build_id,
            BuildTaskExecution.state.in_(["QUEUED", "SELECTING", "RUNNING"]),
        )
        .with_for_update()
    ).all():
        row.state, row.lease_token, row.lease_until = state, None, None
