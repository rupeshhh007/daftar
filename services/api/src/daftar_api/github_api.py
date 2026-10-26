from __future__ import annotations

import base64
import hashlib
import hmac
import re
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any
from urllib.parse import quote, urlencode

from fastapi import APIRouter, Query, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from daftar_api import github_provider as github
from daftar_api.config import get_settings
from daftar_api.errors import ApiError
from daftar_api.github_schemas import (
    GitHubAuthorization,
    GitHubBranch,
    GitHubBranches,
    GitHubConnect,
    GitHubInstallation,
    GitHubInstallations,
    GitHubRepositories,
    GitHubRepository,
    GitHubStatus,
    ProjectRepositoryStatus,
    RepositoryBind,
    RepositoryContent,
    RepositoryEntry,
    RepositoryLink,
)
from daftar_api.models import (
    GitHubConnectAttempt,
    GitHubConnection,
    Project,
    ProjectRepository,
    UserSession,
    Workspace,
)
from daftar_api.team_access import digest, require_member
from daftar_api.team_api import CurrentUser, DbSession

router = APIRouter(prefix="/api/v1", tags=["github"])
CONNECT_COOKIE = "daftar_github_attempt"
COOKIE_PATH = "/api/v1/github/auth"
Page = Annotated[int, Query(ge=1, le=1000)]


def project_access(
    db: Session, project_id: uuid.UUID, user_id: uuid.UUID, *, owner: bool = False
) -> Project:
    project = db.get(Project, project_id)
    if project is None:
        raise ApiError(404, "PROJECT_NOT_FOUND", "Project was not found")
    require_member(db, project.workspace_id, user_id, owner=owner)
    return project


def installation(token: str, installation_id: int) -> None:
    # Direct repository lists also enforce this, but this check rejects a wrong app or suspension.
    # Find within bounded pages without accepting provider-supplied pagination URLs.
    for page in range(1, 11):
        data = github.request("/user/installations", token, {"per_page": 100, "page": page})
        rows = data.get("installations", []) if isinstance(data, dict) else []
        for item in rows:
            if (
                item.get("id") == installation_id
                and item.get("app_id") == get_settings().github_app_id
                and not item.get("suspended_at")
            ):
                return
        if len(rows) < 100:
            break
    raise ApiError(
        404, "GITHUB_INSTALLATION_UNAVAILABLE", "This GitHub installation is unavailable"
    )


def repo_value(raw: dict[str, Any]) -> GitHubRepository:
    try:
        return GitHubRepository.model_validate(
            {
                "id": raw["id"],
                "full_name": raw["full_name"],
                "default_branch": raw["default_branch"],
                "private": raw["private"],
            }
        )
    except (KeyError, ValidationError):
        raise ApiError(
            502, "GITHUB_UNAVAILABLE", "GitHub returned invalid repository details"
        ) from None


def selected_repository(token: str, installation_id: int, repository_id: int) -> None:
    for page in range(1, 101):
        data = github.request(
            f"/user/installations/{installation_id}/repositories",
            token,
            {"per_page": 100, "page": page},
        )
        rows = data.get("repositories", [])
        if any(item.get("id") == repository_id for item in rows):
            return
        if len(rows) < 100:
            break
    raise ApiError(
        404, "GITHUB_RESOURCE_UNAVAILABLE", "Repository is not selected for this installation"
    )


def linked_repository(db: Session, project: Project, token: str) -> tuple[ProjectRepository, str]:
    link = db.get(ProjectRepository, project.id)
    if link is None:
        raise ApiError(409, "REPOSITORY_NOT_LINKED", "Choose a repository first")
    installation(token, link.installation_id)
    selected_repository(token, link.installation_id, link.repository_id)
    # A real request using the user/App intersection revalidates revocation on every browse.
    raw = github.request(f"/repos/{link.full_name}", token)
    if not isinstance(raw, dict) or raw.get("id") != link.repository_id:
        raise ApiError(409, "REPOSITORY_CHANGED", "The repository changed. Choose it again")
    return link, f"/repos/{link.full_name}"


@router.get("/workspaces/{workspace_id}/github", response_model=GitHubStatus)
def status(workspace_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> GitHubStatus:
    require_member(db, workspace_id, identity.user_id)
    connection = db.get(GitHubConnection, workspace_id)
    slug = get_settings().github_app_slug
    return GitHubStatus(
        configured=github.configured(),
        connected=connection is not None,
        login=connection.login if connection else None,
        install_url=f"https://github.com/apps/{slug}/installations/new" if slug else None,
    )


@router.post("/workspaces/{workspace_id}/github/connect", response_model=GitHubAuthorization)
def connect(
    workspace_id: uuid.UUID,
    payload: GitHubConnect,
    request: Request,
    response: Response,
    identity: CurrentUser,
    db: DbSession,
) -> GitHubAuthorization:
    settings = get_settings()
    if not github.configured():
        raise ApiError(503, "GITHUB_NOT_CONFIGURED", "GitHub repository access is not configured")
    state, nonce, verifier = (
        secrets.token_urlsafe(32),
        secrets.token_urlsafe(32),
        secrets.token_urlsafe(64),
    )
    with db.begin():
        require_member(db, workspace_id, identity.user_id, owner=True)
        if payload.project_id:
            project = project_access(db, payload.project_id, identity.user_id, owner=True)
            if project.workspace_id != workspace_id:
                raise ApiError(404, "PROJECT_NOT_FOUND", "Project was not found")
        db.execute(
            delete(GitHubConnectAttempt).where(GitHubConnectAttempt.expires_at <= datetime.now(UTC))
        )
        db.execute(
            delete(GitHubConnectAttempt).where(
                GitHubConnectAttempt.session_hash == identity.session_hash
            )
        )
        db.add(
            GitHubConnectAttempt(
                state_hash=digest(state),
                nonce_hash=digest(nonce),
                session_hash=identity.session_hash,
                workspace_id=workspace_id,
                project_id=payload.project_id,
                code_verifier=verifier,
                expires_at=datetime.now(UTC) + timedelta(minutes=10),
            )
        )
    response.set_cookie(
        CONNECT_COOKIE,
        nonce,
        httponly=True,
        secure=settings.auth_cookie_secure,
        samesite="lax",
        path=COOKIE_PATH,
        max_age=600,
    )
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    )
    return GitHubAuthorization(
        authorization_url="https://github.com/login/oauth/authorize?"
        + urlencode(
            {
                "client_id": settings.github_client_id,
                "redirect_uri": settings.github_callback_url,
                "state": state,
                "code_challenge": challenge,
                "code_challenge_method": "S256",
                "scope": "offline_access",
            }
        )
    )


@router.get("/github/auth/callback", response_class=RedirectResponse)
def callback(
    request: Request,
    db: DbSession,
    state: Annotated[str | None, Query(max_length=100)] = None,
    code: Annotated[str | None, Query(max_length=4000)] = None,
    error: Annotated[str | None, Query(max_length=200)] = None,
) -> RedirectResponse:
    settings = get_settings()
    if settings.deployment_mode != "hosted" or not github.configured():
        raise ApiError(403, "GITHUB_NOT_CONFIGURED", "GitHub repository access is not configured")
    response = RedirectResponse(
        f"{settings.web_app_url.rstrip('/')}/app/team?github=failed", status_code=303
    )
    response.headers.update({"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
    nonce = request.cookies.get(CONNECT_COOKIE)
    response.delete_cookie(
        CONNECT_COOKIE,
        path=COOKIE_PATH,
        secure=settings.auth_cookie_secure,
        httponly=True,
        samesite="lax",
    )
    if error or not state or not code or not nonce or len(nonce) > 100:
        return response
    with db.begin():
        attempt = db.get(GitHubConnectAttempt, digest(state), with_for_update=True)
        if (
            attempt is None
            or attempt.used_at
            or attempt.expires_at <= datetime.now(UTC)
            or not hmac.compare_digest(attempt.nonce_hash, digest(nonce))
        ):
            return response
        auth_session = db.get(UserSession, attempt.session_hash)
        if (
            auth_session is None
            or auth_session.revoked_at
            or auth_session.expires_at <= datetime.now(UTC)
        ):
            return response
        user_id, workspace_id, project_id = (
            auth_session.user_id,
            attempt.workspace_id,
            attempt.project_id,
        )
        require_member(db, workspace_id, user_id, owner=True)
        verifier = attempt.code_verifier
        attempt.used_at, attempt.code_verifier = datetime.now(UTC), ""
    try:
        tokens = github.exchange(
            {"code": code, "code_verifier": verifier, "redirect_uri": settings.github_callback_url}
        )
        user = github.request("/user", tokens["access_token"])
        if (
            not isinstance(user, dict)
            or type(user.get("id")) is not int
            or not isinstance(user.get("login"), str)
        ):
            return response
        with db.begin():
            db.scalar(select(Workspace).where(Workspace.id == workspace_id).with_for_update())
            require_member(db, workspace_id, user_id, owner=True)
            current_attempt = db.get(GitHubConnectAttempt, digest(state), populate_existing=True)
            if current_attempt is None or current_attempt.expires_at <= datetime.now(UTC):
                return response
            db.refresh(auth_session)
            if auth_session.revoked_at or auth_session.expires_at <= datetime.now(UTC):
                return response
            connection = db.get(GitHubConnection, workspace_id)
            if connection is None:
                connection = GitHubConnection(workspace_id=workspace_id)
                db.add(connection)
            connection.connected_by, connection.github_user_id, connection.login = (
                user_id,
                user["id"],
                user["login"],
            )
            github.store_tokens(connection, tokens)
    except ApiError:
        return response
    destination = (
        f"/app/projects/{project_id}?github=connected#files"
        if project_id
        else "/app/team?github=connected"
    )
    response.headers["location"] = settings.web_app_url.rstrip("/") + destination
    return response


@router.delete("/workspaces/{workspace_id}/github", status_code=204)
def disconnect(workspace_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> None:
    with db.begin():
        db.scalar(select(Workspace).where(Workspace.id == workspace_id).with_for_update())
        require_member(db, workspace_id, identity.user_id, owner=True)
        # Clear associations as well, so reconnect never silently re-shares an old repository.
        db.execute(
            delete(ProjectRepository).where(
                ProjectRepository.project_id.in_(
                    select(Project.id).where(Project.workspace_id == workspace_id)
                )
            )
        )
        db.execute(
            delete(GitHubConnectAttempt).where(GitHubConnectAttempt.workspace_id == workspace_id)
        )
        connection = db.get(GitHubConnection, workspace_id, with_for_update=True)
        if connection:
            db.delete(connection)


@router.get("/workspaces/{workspace_id}/github/installations", response_model=GitHubInstallations)
def installations(
    workspace_id: uuid.UUID, identity: CurrentUser, db: DbSession, page: Page = 1
) -> GitHubInstallations:
    require_member(db, workspace_id, identity.user_id, owner=True)
    token = github.workspace_token(workspace_id)
    data = github.request("/user/installations", token, {"per_page": 100, "page": page})
    rows = data.get("installations", [])
    return GitHubInstallations(
        items=[
            GitHubInstallation(id=item["id"], account=item["account"]["login"])
            for item in rows
            if item.get("app_id") == get_settings().github_app_id and not item.get("suspended_at")
        ],
        next_page=page + 1 if len(rows) == 100 else None,
    )


@router.get(
    "/workspaces/{workspace_id}/github/installations/{installation_id}/repositories",
    response_model=GitHubRepositories,
)
def repositories(
    workspace_id: uuid.UUID,
    installation_id: int,
    identity: CurrentUser,
    db: DbSession,
    page: Page = 1,
) -> GitHubRepositories:
    require_member(db, workspace_id, identity.user_id, owner=True)
    token = github.workspace_token(workspace_id)
    installation(token, installation_id)
    data = github.request(
        f"/user/installations/{installation_id}/repositories",
        token,
        {"per_page": 100, "page": page},
    )
    rows = data.get("repositories", [])
    return GitHubRepositories(
        items=[repo_value(item) for item in rows], next_page=page + 1 if len(rows) == 100 else None
    )


@router.get("/projects/{project_id}/repository", response_model=ProjectRepositoryStatus)
def project_repository(
    project_id: uuid.UUID, identity: CurrentUser, db: DbSession
) -> ProjectRepositoryStatus:
    project_access(db, project_id, identity.user_id)
    link = db.get(ProjectRepository, project_id)
    return ProjectRepositoryStatus(repository=RepositoryLink.model_validate(link) if link else None)


@router.post("/projects/{project_id}/repository", response_model=RepositoryLink)
def bind(
    project_id: uuid.UUID, payload: RepositoryBind, identity: CurrentUser, db: DbSession
) -> RepositoryLink:
    project = project_access(db, project_id, identity.user_id, owner=True)
    workspace_id = project.workspace_id
    db.rollback()
    token = github.workspace_token(workspace_id)
    installation(token, payload.installation_id)
    raw = github.request(f"/repos/{payload.full_name}", token)
    repo = repo_value(raw)
    if repo.id != payload.repository_id:
        raise ApiError(409, "REPOSITORY_CHANGED", "The repository changed. Choose it again")
    # Verify installation membership without trusting a client-provided installation id.
    selected_repository(token, payload.installation_id, repo.id)
    with db.begin():
        db.scalar(select(Workspace).where(Workspace.id == workspace_id).with_for_update())
        project_access(db, project_id, identity.user_id, owner=True)
        connection = db.get(GitHubConnection, workspace_id)
        if connection is None or not hmac.compare_digest(
            github.decrypt(connection.access_ciphertext), token
        ):
            raise ApiError(409, "GITHUB_NOT_CONNECTED", "Connect GitHub again")
        link = db.get(ProjectRepository, project_id)
        if link is None:
            link = ProjectRepository(project_id=project_id)
            db.add(link)
        link.installation_id, link.repository_id = payload.installation_id, repo.id
        link.full_name, link.default_branch = repo.full_name, repo.default_branch
    return RepositoryLink.model_validate(link)


@router.delete("/projects/{project_id}/repository", status_code=204)
def unbind(project_id: uuid.UUID, identity: CurrentUser, db: DbSession) -> None:
    with db.begin():
        project_access(db, project_id, identity.user_id, owner=True)
        link = db.get(ProjectRepository, project_id, with_for_update=True)
        if link:
            db.delete(link)


@router.get("/projects/{project_id}/repository/branches", response_model=GitHubBranches)
def branches(
    project_id: uuid.UUID, identity: CurrentUser, db: DbSession, page: Page = 1
) -> GitHubBranches:
    project = project_access(db, project_id, identity.user_id)
    token = github.workspace_token(project.workspace_id)
    _, prefix = linked_repository(db, project, token)
    rows = github.request(prefix + "/branches", token, {"per_page": 100, "page": page})
    return GitHubBranches(
        items=[
            GitHubBranch(name=item["name"], sha=item["commit"]["sha"], protected=item["protected"])
            for item in rows
        ],
        next_page=page + 1 if len(rows) == 100 else None,
    )


@router.get("/projects/{project_id}/repository/content", response_model=RepositoryContent)
def content(
    project_id: uuid.UUID,
    identity: CurrentUser,
    db: DbSession,
    path: Annotated[str, Query(max_length=2000)] = "",
    branch: Annotated[str, Query(min_length=1, max_length=255)] = "main",
    commit: Annotated[str | None, Query(pattern=r"^[0-9a-f]{40}$")] = None,
) -> RepositoryContent:
    if (
        path.startswith("/")
        or "\\" in path
        or any(part in {".", ".."} for part in path.split("/"))
        or any(ord(char) < 32 or ord(char) == 127 for char in path)
    ):
        raise ApiError(422, "INVALID_FILE_PATH", "Choose a repository path")
    project = project_access(db, project_id, identity.user_id)
    token = github.workspace_token(project.workspace_id)
    _, prefix = linked_repository(db, project, token)
    if commit is None:
        revision = github.request(prefix + "/branches/" + quote(branch, safe=""), token)
        commit = revision.get("commit", {}).get("sha", "")
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ApiError(502, "GITHUB_UNAVAILABLE", "GitHub returned an invalid revision")
    raw = github.request(prefix + "/contents/" + quote(path, safe="/"), token, {"ref": commit})
    if isinstance(raw, list):
        entries = [
            RepositoryEntry(
                name=item["name"],
                path=item["path"],
                type="submodule" if item.get("submodule_git_url") else item["type"],
                size=item.get("size", 0),
            )
            for item in raw
        ]
        return RepositoryContent(
            path=path,
            commit_sha=commit,
            type="dir",
            entries=sorted(entries, key=lambda item: (item.type != "dir", item.name.lower())),
            directory_limit_reached=len(raw) >= 1000,
        )
    kind = "submodule" if raw.get("submodule_git_url") else raw.get("type", "file")
    result = RepositoryContent(path=path, commit_sha=commit, type=kind)
    if kind != "file":
        result.unavailable = "Open this link in GitHub to inspect its target."
    elif raw.get("size", 0) > 524288 or raw.get("encoding") != "base64":
        result.unavailable = "This file is too large to preview."
    else:
        try:
            decoded = base64.b64decode(raw.get("content", ""), validate=False)
            if len(decoded) > 524288 or b"\x00" in decoded:
                raise ValueError
            result.text = decoded.decode("utf-8")
        except (ValueError, UnicodeDecodeError):
            result.unavailable = "This file has no text preview."
    return result
