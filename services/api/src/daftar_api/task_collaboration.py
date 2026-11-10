from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query
from pydantic import Field, StringConstraints
from sqlalchemy import select, tuple_
from sqlalchemy.orm import Session

from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.events import append_run_event
from daftar_api.github_api import project_access
from daftar_api.models import (
    Plan,
    PlanTask,
    Project,
    Run,
    TaskComment,
    User,
    Workspace,
    WorkspaceMember,
)
from daftar_api.project_team import enroll
from daftar_api.schemas import ApiModel, EventPayload
from daftar_api.team_api import CurrentUser, DbSession
from daftar_api.team_schemas import MemberResponse

router = APIRouter(prefix="/api/v1", tags=["task-collaboration"])


class TaskAssignment(ApiModel):
    task_id: uuid.UUID
    assigned_user_id: uuid.UUID | None
    revision: int


class PlanCollaboration(ApiModel):
    plan_id: uuid.UUID
    assignments: list[TaskAssignment]
    members: list[MemberResponse]


class AssignmentRequest(ApiModel):
    assigned_user_id: uuid.UUID | None
    expected_revision: int = Field(ge=0)


class TaskCommentRequest(ApiModel):
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
    idempotency_key: Annotated[str, StringConstraints(min_length=1, max_length=100)]


class TaskCommentResponse(ApiModel):
    id: uuid.UUID
    task_id: uuid.UUID
    author_id: uuid.UUID
    author_email: str
    body: str
    created_at: datetime


class TaskCommentPage(ApiModel):
    items: list[TaskCommentResponse]
    older_than: uuid.UUID | None


def accessible_plan(db: Session, plan_id: uuid.UUID, user_id: uuid.UUID) -> tuple[Plan, Project]:
    plan = db.get(Plan, plan_id)
    run = db.get(Run, plan.run_id) if plan else None
    if plan is None or run is None:
        raise ApiError(404, "PLAN_NOT_FOUND", "Plan was not found")
    return plan, project_access(db, run.project_id, user_id)


def accessible_task(
    db: Session, task_id: uuid.UUID, user_id: uuid.UUID
) -> tuple[PlanTask, Plan, Project]:
    task = db.get(PlanTask, task_id)
    if task is None:
        raise ApiError(404, "TASK_NOT_FOUND", "Task was not found")
    plan, project = accessible_plan(db, task.plan_id, user_id)
    return task, plan, project


def assignment(task: PlanTask) -> TaskAssignment:
    return TaskAssignment(
        task_id=task.id, assigned_user_id=task.assigned_user_id, revision=task.assignment_revision
    )


def comment_response(comment: TaskComment, email: str) -> TaskCommentResponse:
    return TaskCommentResponse(
        id=comment.id,
        task_id=comment.task_id,
        author_id=comment.author_id,
        author_email=email,
        body=comment.body,
        created_at=comment.created_at,
    )


@router.get("/plans/{plan_id}/collaboration", response_model=PlanCollaboration)
def collaboration(plan_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> PlanCollaboration:
    plan, project = accessible_plan(db, plan_id, identity.user_id)
    members = db.execute(
        select(User, WorkspaceMember.role)
        .join(WorkspaceMember)
        .where(WorkspaceMember.workspace_id == project.workspace_id)
        .order_by(User.email)
    ).all()
    return PlanCollaboration(
        plan_id=plan.id,
        assignments=[assignment(task) for task in plan.tasks],
        members=[MemberResponse(id=user.id, email=user.email, role=role) for user, role in members],
    )


@router.post("/tasks/{task_id}/assignment", response_model=TaskAssignment)
def assign_task(
    task_id: uuid.UUID,
    payload: AssignmentRequest,
    identity: CurrentUser,
    db: DbSession,
) -> TaskAssignment:
    task, plan, project = accessible_task(db, task_id, identity.user_id)
    # Serialize with workspace membership removal before locking the task.
    db.scalar(select(Workspace).where(Workspace.id == project.workspace_id).with_for_update())
    member = db.get(
        WorkspaceMember, (project.workspace_id, identity.user_id), populate_existing=True
    )
    if member is None:
        raise ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace was not found")
    locked_task = db.scalar(
        select(PlanTask)
        .where(PlanTask.id == task_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    assert locked_task is not None
    task = locked_task
    db.scalar(select(Run).where(Run.id == plan.run_id).with_for_update())
    latest = db.scalar(
        select(Plan.id).where(Plan.run_id == plan.run_id).order_by(Plan.version.desc()).limit(1)
    )
    if latest != plan.id:
        raise ApiError(409, "PLAN_SUPERSEDED", "Open the latest plan to assign tasks")
    if member.role != "owner" and (
        payload.assigned_user_id not in {None, identity.user_id}
        or task.assigned_user_id not in {None, identity.user_id}
    ):
        raise ApiError(
            403, "TASK_ASSIGNMENT_FORBIDDEN", "Members can claim or release their own tasks"
        )
    if (
        payload.assigned_user_id
        and db.get(WorkspaceMember, (project.workspace_id, payload.assigned_user_id)) is None
    ):
        raise ApiError(422, "ASSIGNEE_NOT_MEMBER", "Choose a current workspace member")
    if task.assigned_user_id == payload.assigned_user_id:
        return assignment(task)
    if task.assignment_revision != payload.expected_revision:
        raise ApiError(
            409, "TASK_ASSIGNMENT_CHANGED", "Task ownership changed; refresh and try again"
        )
    if payload.assigned_user_id is not None:
        enroll(db, project, payload.assigned_user_id)
    task.assigned_user_id = payload.assigned_user_id
    task.assignment_revision += 1
    append_run_event(
        db,
        plan.run_id,
        EventType.TASK_UPDATED,
        EventPayload(
            task_id=task.id,
            message="Task ownership updated.",
        ),
    )
    db.commit()
    return assignment(task)


@router.get("/tasks/{task_id}/comments", response_model=TaskCommentPage)
def comments(
    task_id: uuid.UUID,
    identity: CurrentUser,
    db: DbSession,
    older_than: Annotated[uuid.UUID | None, Query()] = None,
) -> TaskCommentPage:
    accessible_task(db, task_id, identity.user_id)
    statement = (
        select(TaskComment, User.email)
        .join(User, User.id == TaskComment.author_id)
        .where(TaskComment.task_id == task_id)
    )
    if older_than:
        cursor = db.get(TaskComment, older_than)
        if cursor is None or cursor.task_id != task_id:
            raise ApiError(422, "COMMENT_CURSOR_INVALID", "Comment cursor is invalid")
        statement = statement.where(
            tuple_(TaskComment.created_at, TaskComment.id) < (cursor.created_at, cursor.id)
        )
    rows = db.execute(
        statement.order_by(TaskComment.created_at.desc(), TaskComment.id.desc()).limit(51)
    ).all()
    page = rows[:50]
    return TaskCommentPage(
        items=[comment_response(row, email) for row, email in reversed(page)],
        older_than=page[-1][0].id if len(rows) > 50 else None,
    )


@router.post("/tasks/{task_id}/comments", response_model=TaskCommentResponse)
def add_comment(
    task_id: uuid.UUID,
    payload: TaskCommentRequest,
    identity: CurrentUser,
    db: DbSession,
) -> TaskCommentResponse:
    _, plan, project = accessible_task(db, task_id, identity.user_id)
    db.scalar(select(Workspace).where(Workspace.id == project.workspace_id).with_for_update())
    if (
        db.get(WorkspaceMember, (project.workspace_id, identity.user_id), populate_existing=True)
        is None
    ):
        raise ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace was not found")
    prior = db.scalar(
        select(TaskComment).where(
            TaskComment.task_id == task_id,
            TaskComment.author_id == identity.user_id,
            TaskComment.idempotency_key == payload.idempotency_key,
        )
    )
    if prior:
        if prior.body != payload.body:
            raise ApiError(
                409, "COMMENT_REQUEST_REUSED", "This comment request already saved different text"
            )
        return comment_response(prior, identity.email)
    comment = TaskComment(
        task_id=task_id,
        author_id=identity.user_id,
        body=payload.body,
        idempotency_key=payload.idempotency_key,
    )
    db.add(comment)
    db.flush()
    append_run_event(
        db,
        plan.run_id,
        EventType.TASK_UPDATED,
        EventPayload(task_id=task_id, message="A teammate commented on this task."),
    )
    db.commit()
    return comment_response(comment, identity.email)
