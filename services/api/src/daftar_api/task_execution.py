"""Public projections and cancellation of durable engineering specialists."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, aliased, load_only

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
        .options(
            load_only(
                BuildTaskExecution.id,
                BuildTaskExecution.task_id,
                BuildTaskExecution.ordinal,
                BuildTaskExecution.title,
                BuildTaskExecution.state,
                BuildTaskExecution.lease_until,
                BuildTaskExecution.dependencies,
                BuildTaskExecution.read_paths,
                BuildTaskExecution.write_paths,
                BuildTaskExecution.summary,
                BuildTaskExecution.error_message,
                raiseload=True,
            )
        )
        .where(BuildTaskExecution.build_id == build_id)
        .order_by(BuildTaskExecution.ordinal)
    ).all()
    if not rows:
        parent = aliased(TeamBuild)
        origin_id = db.scalar(
            select(parent.id)
            .select_from(TeamBuild)
            .join(parent, parent.id == TeamBuild.parent_build_id)
            .where(
                TeamBuild.id == build_id,
                TeamBuild.state == "REVIEW",
                parent.state == "REVIEW",
                TeamBuild.source_inspections != [],
                TeamBuild.plan_id == parent.plan_id,
                TeamBuild.project_id == parent.project_id,
                TeamBuild.repository_id == parent.repository_id,
                TeamBuild.base_commit == parent.base_commit,
                TeamBuild.patch == parent.patch,
                TeamBuild.source_inspections == parent.source_inspections,
            )
        )
        if origin_id:
            # Fresh checks of an unchanged retained patch are not fresh agent work.
            retained = task_executions(db, origin_id, _visited=_visited | {build_id})
            return [
                task.model_copy(
                    update={
                        "active": False,
                        "summary": task.summary
                        if (task.summary or "").startswith("Retained proposal.")
                        else "Retained proposal. " + (task.summary or ""),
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
