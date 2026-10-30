from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter
from sqlalchemy import select

from daftar_api import github_provider as github
from daftar_api.errors import ApiError
from daftar_api.github_api import project_access
from daftar_api.models import (
    BuildPublication,
    BuildWorkerPresence,
    GitHubConnection,
    Project,
    ProjectRepository,
)
from daftar_api.publication_schemas import PublicationCreate, PublicationResponse, PublicationStatus
from daftar_api.publication_service import (
    approval_digest,
    preview,
    publication_event,
    publication_response,
    require_task_acceptance,
    write_access,
)
from daftar_api.team_api import CurrentUser, DbSession
from daftar_api.team_build_api import accessible_build

router = APIRouter(prefix="/api/v1", tags=["publication"])


@router.get("/team-builds/{build_id}/publication", response_model=PublicationStatus)
def status(build_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> PublicationStatus:
    build = accessible_build(db, build_id, identity.user_id)
    project = project_access(db, build.project_id, identity.user_id)
    row = db.scalar(select(BuildPublication).where(BuildPublication.build_id == build.id))
    value = PublicationStatus(
        latest=publication_response(db, row) if row else None,
        preview=None,
        writable=False,
        reason=None,
    )
    try:
        project_access(db, build.project_id, identity.user_id, owner=True)
        value.preview = preview(db, build, identity.user_id)
        require_task_acceptance(db, build)
        presence = db.get(BuildWorkerPresence, project.workspace_id)
        if (
            not presence
            or not presence.execution_last_seen
            or presence.execution_last_seen < datetime.now(UTC) - timedelta(seconds=20)
        ):
            raise ApiError(503, "PUBLICATION_WORKER_OFFLINE", "Publication worker offline")
        if not row or row.state == "NEEDS_INPUT":
            write_access(db, project, github.workspace_token(project.workspace_id))
        value.writable = True
    except ApiError as error:
        value.reason = error.message
    return value


@router.post("/team-builds/{build_id}/publication", response_model=PublicationResponse)
def create(
    build_id: uuid.UUID,
    payload: PublicationCreate,
    identity: CurrentUser,
    db: DbSession,
) -> PublicationResponse:
    build = accessible_build(db, build_id, identity.user_id)
    project = project_access(db, build.project_id, identity.user_id, owner=True)
    db.scalar(select(Project).where(Project.id == project.id).with_for_update())
    row = db.scalar(select(BuildPublication).where(BuildPublication.build_id == build.id))
    if row:
        if payload.approval_digest != approval_digest(
            build.repository_name, row.base_branch, row.title, row.body
        ):
            raise ApiError(
                409, "PUBLICATION_APPROVAL_CHANGED", "Publication text changed; review again"
            )
        if (row.patch_digest, row.verification_id) != (
            payload.patch_digest,
            payload.verification_id,
        ):
            raise ApiError(
                409, "PUBLICATION_APPROVAL_CHANGED", "Review the retained publication first"
            )
        return publication_response(db, row)
    value = preview(db, build, identity.user_id)
    require_task_acceptance(db, build)
    if (value.patch_digest, value.verification_id) != (
        payload.patch_digest,
        payload.verification_id,
    ):
        raise ApiError(
            409, "PUBLICATION_APPROVAL_CHANGED", "The patch or check changed; review again"
        )
    if payload.approval_digest != value.approval_digest:
        raise ApiError(
            409, "PUBLICATION_APPROVAL_CHANGED", "Publication text changed; review again"
        )
    availability = status(build_id, identity, db)
    if not availability.writable:
        raise ApiError(
            409, "PUBLICATION_UNAVAILABLE", availability.reason or "Publication unavailable"
        )
    connection = db.get(GitHubConnection, project.workspace_id)
    link = db.get(ProjectRepository, project.id)
    assert connection and link
    row = BuildPublication(
        build_id=build.id,
        installation_id=link.installation_id,
        github_user_id=connection.github_user_id,
        verification_id=value.verification_id,
        requested_by=identity.user_id,
        patch_digest=value.patch_digest,
        branch=value.branch,
        base_branch=value.base_branch,
        title=value.title,
        body=value.body,
        state="QUEUED",
        phase="Draft PR approved; queued",
    )
    db.add(row)
    db.flush()
    publication_event(db, row, "Owner approved this exact patch for a GitHub draft PR.")
    db.commit()
    return publication_response(db, row)


@router.post("/team-builds/{build_id}/publication/resume", response_model=PublicationResponse)
def resume(
    build_id: uuid.UUID, payload: PublicationCreate, identity: CurrentUser, db: DbSession
) -> PublicationResponse:
    build = accessible_build(db, build_id, identity.user_id)
    project = project_access(db, build.project_id, identity.user_id, owner=True)
    db.scalar(select(Project).where(Project.id == project.id).with_for_update())
    row = db.scalar(
        select(BuildPublication).where(BuildPublication.build_id == build.id).with_for_update()
    )
    if row is None:
        raise ApiError(404, "PUBLICATION_NOT_FOUND", "No publication attempt exists")
    if payload.approval_digest != approval_digest(
        build.repository_name, row.base_branch, row.title, row.body
    ):
        raise ApiError(
            409, "PUBLICATION_APPROVAL_CHANGED", "Publication text changed; review again"
        )
    if (row.patch_digest, row.verification_id) != (payload.patch_digest, payload.verification_id):
        raise ApiError(
            409, "PUBLICATION_APPROVAL_CHANGED", "This approval belongs to another patch"
        )
    if row.state == "NEEDS_INPUT":
        value = preview(db, build, identity.user_id)
        require_task_acceptance(db, build)
        if value.verification_id != row.verification_id:
            raise ApiError(
                409,
                "PUBLICATION_APPROVAL_CHANGED",
                "Check evidence changed; this publication cannot resume",
            )
        write_access(db, project, github.workspace_token(project.workspace_id))
        row.state, row.phase, row.requested_by = (
            "QUEUED",
            "Reconciling existing branch and PR",
            identity.user_id,
        )
        publication_event(db, row, row.phase)
        db.commit()
    return publication_response(db, row)


@router.post("/team-builds/{build_id}/publication/stop", response_model=PublicationResponse)
def stop(build_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> PublicationResponse:
    build = accessible_build(db, build_id, identity.user_id)
    project_access(db, build.project_id, identity.user_id, owner=True)
    row = db.scalar(
        select(BuildPublication).where(BuildPublication.build_id == build.id).with_for_update()
    )
    if row is None:
        raise ApiError(404, "PUBLICATION_NOT_FOUND", "No publication attempt exists")
    if row.state in {"QUEUED", "RUNNING"}:
        row.state, row.phase = (
            "NEEDS_INPUT",
            "Stopped. Resume reconciles any branch or PR already created",
        )
        row.lease_token, row.lease_until = None, None
        publication_event(db, row, row.phase)
        db.commit()
    return publication_response(db, row)
