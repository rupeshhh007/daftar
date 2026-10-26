from __future__ import annotations

import base64
import uuid
from collections.abc import Generator
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from cryptography.fernet import Fernet
from daftar_api import github_provider as github
from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.github_api import CONNECT_COOKIE
from daftar_api.models import GitHubConnectAttempt, GitHubConnection, ProjectRepository
from daftar_api.team_access import digest
from fastapi.testclient import TestClient
from test_team import invite, workspace
from test_team import team_clients as team_clients

REPO = {
    "id": 12345678900,
    "full_name": "octocat/hackathon",
    "default_branch": "main",
    "private": True,
}
SHA = "a" * 40


@pytest.fixture
def github_team(
    team_clients: tuple[TestClient, TestClient, TestClient], monkeypatch: pytest.MonkeyPatch
) -> Generator[tuple[TestClient, TestClient, TestClient, str, str, dict[str, Any]], None, None]:
    for key, value in {
        "DAFTAR_GITHUB_APP_ID": "42",
        "DAFTAR_GITHUB_APP_SLUG": "daftar-test",
        "DAFTAR_GITHUB_CLIENT_ID": "test-app-client",
        "DAFTAR_GITHUB_CLIENT_SECRET": "test-app-secret",
        "DAFTAR_GITHUB_TOKEN_KEY": Fernet.generate_key().decode(),
    }.items():
        monkeypatch.setenv(key, value)
    get_settings.cache_clear()
    owner, member, outsider = team_clients
    wid = workspace(owner)
    member.post("/api/v1/invitations/accept", json={"token": invite(owner, wid)["token"]})
    member.headers["X-Daftar-Workspace"] = wid
    pid = owner.post("/api/v1/projects", json={"name": "Repository fixture"}).json()["id"]
    state: dict[str, Any] = {"selected": True, "suspended": False, "calls": [], "exchanges": []}

    def request(path: str, token: str, params: dict[str, str | int] | None = None) -> Any:
        assert token in {"server-access-token", "new-access-token"}
        state["calls"].append((path, params))
        if path == "/user":
            return {"id": 7788, "login": "octocat"}
        if path == "/user/installations":
            return {
                "installations": [
                    {
                        "id": 55,
                        "app_id": 42,
                        "account": {"login": "octocat"},
                        "suspended_at": "2026-10-26" if state["suspended"] else None,
                    }
                ]
            }
        if path == "/user/installations/55/repositories":
            return {"repositories": [REPO] if state["selected"] else []}
        if path == "/repos/octocat/hackathon":
            return REPO
        if path.endswith("/branches"):
            return [{"name": "main", "protected": True, "commit": {"sha": SHA}}]
        if "/branches/" in path:
            return {"commit": {"sha": SHA}}
        if "/contents/" in path:
            assert params == {"ref": SHA}
            if path.endswith("/contents/"):
                return [{"name": "src", "path": "src", "type": "dir", "size": 0}]
            if path.endswith("/contents/src"):
                return [{"name": "index.ts", "path": "src/index.ts", "type": "file", "size": 30}]
            return {
                "type": "file",
                "size": 30,
                "encoding": "base64",
                "content": base64.b64encode(b"<script>alert('escaped')</script>").decode(),
            }
        raise AssertionError(path)

    def exchange(payload: dict[str, str]) -> dict[str, Any]:
        state["exchanges"].append(payload)
        return {
            "access_token": "server-access-token",
            "refresh_token": "server-refresh-token",
            "expires_in": 28800,
            "refresh_token_expires_in": 15000000,
        }

    monkeypatch.setattr(github, "request", request)
    monkeypatch.setattr(github, "exchange", exchange)
    yield owner, member, outsider, wid, pid, state
    get_settings.cache_clear()


def authorize(owner: TestClient, wid: str, pid: str) -> dict[str, str]:
    response = owner.post(f"/api/v1/workspaces/{wid}/github/connect", json={"project_id": pid})
    assert response.status_code == 200, response.text
    query = parse_qs(urlparse(response.json()["authorization_url"]).query)
    assert query["scope"] == ["offline_access"] and query["code_challenge_method"] == ["S256"]
    finished = owner.get(
        f"/api/v1/github/auth/callback?state={query['state'][0]}&code=test-code",
        follow_redirects=False,
    )
    assert (
        finished.status_code == 303
        and f"/app/projects/{pid}?github=connected#files" in finished.headers["location"]
    ), finished.text
    return {"state": query["state"][0]}


def bind(owner: TestClient, pid: str) -> None:
    response = owner.post(
        f"/api/v1/projects/{pid}/repository",
        json={"installation_id": 55, "repository_id": REPO["id"], "full_name": REPO["full_name"]},
    )
    assert response.status_code == 200, response.text


def test_real_connection_repository_and_commit_pinned_files(github_team: tuple[Any, ...]) -> None:
    owner, member, outsider, wid, pid, state = github_team
    authorize(owner, wid, pid)
    assert len(state["exchanges"]) == 1
    assert state["exchanges"][0]["code_verifier"]
    with SessionLocal() as db:
        connection = db.get(GitHubConnection, uuid.UUID(wid))
        assert connection is not None
        assert "server-access-token" not in connection.access_ciphertext
        assert (
            connection.refresh_ciphertext
            and "server-refresh-token" not in connection.refresh_ciphertext
        )
        assert github.decrypt(connection.access_ciphertext) == "server-access-token"
    installations = owner.get(f"/api/v1/workspaces/{wid}/github/installations")
    assert installations.json()["items"] == [{"id": 55, "account": "octocat"}]
    assert member.get(f"/api/v1/workspaces/{wid}/github/installations").status_code == 403
    assert outsider.get(f"/api/v1/workspaces/{wid}/github").status_code == 404
    bind(owner, pid)
    assert (
        member.get(f"/api/v1/projects/{pid}/repository").json()["repository"]["full_name"]
        == REPO["full_name"]
    )
    assert (
        member.post(
            f"/api/v1/projects/{pid}/repository",
            json={
                "installation_id": 55,
                "repository_id": REPO["id"],
                "full_name": REPO["full_name"],
            },
        ).status_code
        == 403
    )
    assert outsider.get(f"/api/v1/projects/{pid}/repository/content").status_code == 404
    branches = member.get(f"/api/v1/projects/{pid}/repository/branches")
    assert branches.json()["items"] == [{"name": "main", "sha": SHA, "protected": True}]
    root = member.get(f"/api/v1/projects/{pid}/repository/content?branch=main")
    assert root.status_code == 200, root.text
    assert root.json()["commit_sha"] == SHA and root.json()["type"] == "dir"
    file = member.get(
        f"/api/v1/projects/{pid}/repository/content",
        params={"path": "src/index.ts", "branch": "main", "commit": SHA},
    )
    assert file.json()["text"] == "<script>alert('escaped')</script>"
    assert "server-access-token" not in file.text
    for raw in ["/etc/passwd", "../secret", "src/../secret", "src\\secret", "src/\x00x"]:
        assert (
            member.get(
                f"/api/v1/projects/{pid}/repository/content", params={"path": raw}
            ).status_code
            == 422
        )
    state["selected"] = False
    assert member.get(f"/api/v1/projects/{pid}/repository/content").status_code == 404
    state["selected"] = True
    state["suspended"] = True
    assert member.get(f"/api/v1/projects/{pid}/repository/branches").status_code == 404


def test_forged_replayed_and_logged_out_callbacks_do_not_connect(
    github_team: tuple[Any, ...],
) -> None:
    owner, member, _, wid, pid, state = github_team
    started = owner.post(
        f"/api/v1/workspaces/{wid}/github/connect", json={"project_id": pid}
    ).json()
    query = parse_qs(urlparse(started["authorization_url"]).query)
    callback = f"/api/v1/github/auth/callback?state={query['state'][0]}&code=test-code"
    assert "github=failed" in member.get(callback, follow_redirects=False).headers["location"]
    assert state["exchanges"] == []
    cookie = owner.cookies.get(CONNECT_COOKIE)
    assert "github=connected" in owner.get(callback, follow_redirects=False).headers["location"]
    owner.cookies.set(CONNECT_COOKIE, str(cookie))
    assert "github=failed" in owner.get(callback, follow_redirects=False).headers["location"]
    assert len(state["exchanges"]) == 1
    with SessionLocal() as db:
        attempt = db.get(GitHubConnectAttempt, digest(query["state"][0]))
        assert attempt is not None and attempt.used_at and not attempt.code_verifier
    new = owner.post(f"/api/v1/workspaces/{wid}/github/connect", json={}).json()
    newstate = parse_qs(urlparse(new["authorization_url"]).query)["state"][0]
    owner.post("/api/v1/auth/logout")
    assert (
        "github=failed"
        in owner.get(
            f"/api/v1/github/auth/callback?state={newstate}&code=test-code", follow_redirects=False
        ).headers["location"]
    )
    assert len(state["exchanges"]) == 1


def test_disconnect_clears_tokens_associations_and_pending_attempts(
    github_team: tuple[Any, ...],
) -> None:
    owner, member, _, wid, pid, _ = github_team
    authorize(owner, wid, pid)
    bind(owner, pid)
    assert member.delete(f"/api/v1/workspaces/{wid}/github").status_code == 403
    assert owner.delete(f"/api/v1/workspaces/{wid}/github").status_code == 204
    with SessionLocal() as db:
        assert db.get(GitHubConnection, uuid.UUID(wid)) is None
        assert db.get(ProjectRepository, uuid.UUID(pid)) is None
    assert member.get(f"/api/v1/projects/{pid}/repository").json() == {"repository": None}


def test_refresh_rotates_once_and_does_not_replay_after_ambiguous_failure(
    github_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    owner, _, _, wid, pid, _ = github_team
    authorize(owner, wid, pid)

    def expire() -> None:
        with SessionLocal() as db, db.begin():
            connection = db.get(GitHubConnection, uuid.UUID(wid))
            assert connection
            connection.expires_at = datetime.now(UTC) - timedelta(seconds=1)

    expire()
    calls = []

    def refresh(payload: dict[str, str]) -> dict[str, Any]:
        assert payload == {"grant_type": "refresh_token", "refresh_token": "server-refresh-token"}
        calls.append(payload)
        return {
            "access_token": "new-access-token",
            "refresh_token": "new-refresh-token",
            "expires_in": 28800,
            "refresh_token_expires_in": 15000000,
        }

    monkeypatch.setattr(github, "exchange", refresh)
    assert github.workspace_token(uuid.UUID(wid)) == "new-access-token"
    assert github.workspace_token(uuid.UUID(wid)) == "new-access-token"
    assert len(calls) == 1
    expire()

    def ambiguous(_payload: dict[str, str]) -> dict[str, Any]:
        calls.append(_payload)
        raise ApiError(502, "GITHUB_UNAVAILABLE", "timeout")

    monkeypatch.setattr(github, "exchange", ambiguous)
    with pytest.raises(ApiError):
        github.workspace_token(uuid.UUID(wid))
    with pytest.raises(ApiError) as failure:
        github.workspace_token(uuid.UUID(wid))
    assert failure.value.code == "GITHUB_RECONNECT" and len(calls) == 2


@pytest.mark.parametrize(
    "status,expected", [(401, 409), (403, 403), (404, 404), (429, 429), (500, 502), (302, 404)]
)
def test_provider_errors_never_expose_response_secrets(
    monkeypatch: pytest.MonkeyPatch, status: int, expected: int
) -> None:
    original = httpx.Client

    def handle(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "api.github.com"
        assert request.headers["Authorization"] == "Bearer secret"
        return httpx.Response(
            status,
            json={"message": "private-credential"},
            headers={"location": "https://attacker.invalid"},
        )

    monkeypatch.setattr(
        httpx, "Client", lambda **kwargs: original(**kwargs, transport=httpx.MockTransport(handle))
    )
    with pytest.raises(ApiError) as failure:
        github.request("/user", "secret")
    assert failure.value.status_code == expected
    assert "private-credential" not in failure.value.message


def test_disconnect_during_authorization_does_not_recreate_connection(
    github_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    from sqlalchemy import delete

    owner, _, _, wid, pid, _ = github_team
    original_exchange = github.exchange

    def interrupted(payload: dict[str, str]) -> dict[str, Any]:
        with SessionLocal() as db, db.begin():
            db.execute(
                delete(GitHubConnectAttempt).where(
                    GitHubConnectAttempt.workspace_id == uuid.UUID(wid)
                )
            )
        return original_exchange(payload)

    monkeypatch.setattr(github, "exchange", interrupted)
    started = owner.post(
        f"/api/v1/workspaces/{wid}/github/connect", json={"project_id": pid}
    ).json()
    state = parse_qs(urlparse(started["authorization_url"]).query)["state"][0]
    finished = owner.get(
        f"/api/v1/github/auth/callback?state={state}&code=test-code", follow_redirects=False
    )
    assert "github=failed" in finished.headers["location"]
    with SessionLocal() as db:
        assert db.get(GitHubConnection, uuid.UUID(wid)) is None


def test_parallel_refresh_uses_one_rotating_token(
    github_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    owner, _, _, wid, pid, _ = github_team
    authorize(owner, wid, pid)
    with SessionLocal() as db, db.begin():
        connection = db.get(GitHubConnection, uuid.UUID(wid))
        assert connection
        connection.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    entered, release = Event(), Event()
    calls: list[dict[str, str]] = []

    def exchange(payload: dict[str, str]) -> dict[str, Any]:
        calls.append(payload)
        entered.set()
        assert release.wait(5)
        return {
            "access_token": "new-access-token",
            "refresh_token": "rotated-refresh",
            "expires_in": 28800,
            "refresh_token_expires_in": 15000000,
        }

    monkeypatch.setattr(github, "exchange", exchange)
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(github.workspace_token, uuid.UUID(wid))
        assert entered.wait(5)
        second = pool.submit(github.workspace_token, uuid.UUID(wid))
        release.set()
        assert first.result(timeout=8) == second.result(timeout=8) == "new-access-token"
    assert len(calls) == 1


@pytest.mark.parametrize(
    "name", ["../user", "owner/..", "owner/.", "owner/repo?token=x", "owner/repo/other"]
)
def test_repository_names_cannot_escape_api_paths(github_team: tuple[Any, ...], name: str) -> None:
    owner, _, _, _, pid, state = github_team
    response = owner.post(
        f"/api/v1/projects/{pid}/repository",
        json={"full_name": name, "installation_id": 55, "repository_id": REPO["id"]},
    )
    assert response.status_code == 422
    assert state["calls"] == []


def test_wrong_encryption_key_does_not_destroy_recoverable_credentials(
    github_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    owner, _, _, wid, pid, _ = github_team
    authorize(owner, wid, pid)
    with SessionLocal() as db, db.begin():
        connection = db.get(GitHubConnection, uuid.UUID(wid))
        assert connection
        connection.expires_at = datetime.now(UTC) - timedelta(seconds=1)
        original = connection.refresh_ciphertext

    def unavailable(_value: str) -> str:
        raise ApiError(503, "GITHUB_KEY_UNAVAILABLE", "Connection needs administrator attention")

    monkeypatch.setattr(github, "decrypt", unavailable)
    with pytest.raises(ApiError) as failure:
        github.workspace_token(uuid.UUID(wid))
    assert failure.value.code == "GITHUB_KEY_UNAVAILABLE"
    with SessionLocal() as db:
        connection = db.get(GitHubConnection, uuid.UUID(wid))
        assert connection and connection.refresh_ciphertext == original
