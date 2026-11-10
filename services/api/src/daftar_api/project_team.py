"""Project participation and task handoff; workspace access remains authoritative."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Response
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.events import append_run_event
from daftar_api.github_api import project_access
from daftar_api.models import (
    Plan,
    PlanTask,
    Project,
    ProjectParticipant,
    Run,
    User,
    Workspace,
    WorkspaceMember,
)
from daftar_api.schemas import ApiModel, EventPayload
from daftar_api.team_api import CurrentUser, DbSession
from daftar_api.team_schemas import MemberResponse

router = APIRouter(prefix="/api/v1", tags=["project-team"])


class ProjectTeamResponse(ApiModel):
    project_id: uuid.UUID
    members: list[MemberResponse]
    available: list[MemberResponse]


def enroll(db: Session, project: Project, user_id: uuid.UUID) -> None:
    db.execute(
        insert(ProjectParticipant)
        .values(project_id=project.id, workspace_id=project.workspace_id, user_id=user_id)
        .on_conflict_do_nothing()
    )


def team_response(db: Session, project: Project) -> ProjectTeamResponse:
    participants = set(
        db.scalars(
            select(ProjectParticipant.user_id).where(ProjectParticipant.project_id == project.id)
        ).all()
    )
    people = db.execute(
        select(User.id, User.email, WorkspaceMember.role)
        .join(WorkspaceMember)
        .where(WorkspaceMember.workspace_id == project.workspace_id)
        .order_by(User.email)
    ).all()
    members: list[MemberResponse] = []
    available: list[MemberResponse] = []
    for user_id, email, role in people:
        row = MemberResponse(id=user_id, email=email, role=role)
        (members if user_id in participants else available).append(row)
    return ProjectTeamResponse(project_id=project.id, members=members, available=available)


def lock_team(db: Session, project: Project, actor_id: uuid.UUID, target_id: uuid.UUID) -> None:
    db.scalar(select(Workspace).where(Workspace.id == project.workspace_id).with_for_update())
    actor = db.get(WorkspaceMember, (project.workspace_id, actor_id), populate_existing=True)
    if actor is None:
        raise ApiError(404, "WORKSPACE_NOT_FOUND", "Workspace was not found")
    if actor_id != target_id and actor.role != "owner":
        raise ApiError(403, "OWNER_REQUIRED", "Only a workspace owner can change another teammate")


@router.get("/projects/{project_id}/team", response_model=ProjectTeamResponse)
def project_team(
    project_id: uuid.UUID, identity: CurrentUser, db: DbSession, response: Response
) -> ProjectTeamResponse:
    project = project_access(db, project_id, identity.user_id)
    response.headers["Cache-Control"] = "no-store"
    return team_response(db, project)


@router.put("/projects/{project_id}/team/{user_id}", response_model=ProjectTeamResponse)
def join_project(
    project_id: uuid.UUID, user_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> ProjectTeamResponse:
    project = project_access(db, project_id, identity.user_id, owner=user_id != identity.user_id)
    lock_team(db, project, identity.user_id, user_id)
    if db.get(WorkspaceMember, (project.workspace_id, user_id), populate_existing=True) is None:
        raise ApiError(422, "ASSIGNEE_NOT_MEMBER", "Invite this person to the workspace first")
    enroll(db, project, user_id)
    db.commit()
    return team_response(db, project)


@router.delete("/projects/{project_id}/team/{user_id}", response_model=ProjectTeamResponse)
def leave_project(
    project_id: uuid.UUID, user_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> ProjectTeamResponse:
    project = project_access(db, project_id, identity.user_id, owner=user_id != identity.user_id)
    lock_team(db, project, identity.user_id, user_id)
    participant = db.get(ProjectParticipant, (project_id, user_id))
    if participant is not None:
        tasks = db.scalars(
            select(PlanTask)
            .join(Plan)
            .join(Run)
            .where(Run.project_id == project_id, PlanTask.assigned_user_id == user_id)
            .with_for_update(of=PlanTask)
        ).all()
        for task in tasks:
            task.assigned_user_id = None
            task.assignment_revision += 1
            plan = db.get(Plan, task.plan_id)
            assert plan is not None
            append_run_event(
                db,
                plan.run_id,
                EventType.TASK_UPDATED,
                EventPayload(
                    task_id=task.id, message="Task released after its teammate left the project."
                ),
            )
        db.delete(participant)
        db.commit()
    return team_response(db, project)
