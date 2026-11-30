from __future__ import annotations

import uuid
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from datetime import UTC, datetime, timedelta
from threading import Barrier
from typing import Any

import pytest
from daftar_api import missions, team_identity
from daftar_api.config import Settings, get_settings
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.main import create_app
from daftar_api.models import (
    Approval,
    AuthRateBucket,
    Job,
    Plan,
    Project,
    Run,
    SignInAttempt,
    User,
    UserSession,
    Workspace,
    WorkspaceInvitation,
    WorkspaceMember,
)
from daftar_api.team_access import (
    AUTH_COOKIE,
    authorize_project_request,
    digest,
    stream_access_allowed,
)
from daftar_api.team_identity import VerifiedUser
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import delete, select
from starlette.requests import Request


@pytest.fixture
def team_clients(
    monkeypatch: pytest.MonkeyPatch,
) -> Generator[tuple[TestClient, TestClient, TestClient], None, None]:
    monkeypatch.setenv("DAFTAR_DEPLOYMENT_MODE", "hosted")
    monkeypatch.setenv("DAFTAR_SUPABASE_URL", "https://test.supabase.co")
    monkeypatch.setenv("DAFTAR_SUPABASE_PUBLISHABLE_KEY", "test-publishable-key")
    monkeypatch.setenv("DAFTAR_CORS_ORIGINS", '["https://app.test"]')
    get_settings.cache_clear()
    users: list[uuid.UUID] = []
    identities: dict[str, uuid.UUID] = {}

    async def verify(email: str, code: str) -> VerifiedUser:
        if code != "123456":
            raise ApiError(400, "SIGN_IN_FAILED", "Invalid code")
        user_id = identities.setdefault(email, uuid.uuid4())
        users.append(user_id)
        return VerifiedUser(user_id, email)

    async def send(_email: str, _challenge: str) -> None:
        return None

    monkeypatch.setattr(team_identity, "verify_code", verify)
    monkeypatch.setattr(team_identity, "request_link", send)
    with SessionLocal() as db, db.begin():
        db.execute(delete(AuthRateBucket))
        db.execute(delete(SignInAttempt))
    try:
        with ExitStack() as stack:
            first, second, third = [
                stack.enter_context(TestClient(create_app(), base_url="https://testserver"))
                for _ in range(3)
            ]
            clients = (first, second, third)
            for client, email in zip(
                clients,
                ["owner@example.com", "member@example.com", "outsider@example.com"],
                strict=True,
            ):
                client.headers["Origin"] = "https://app.test"
                response = client.post(
                    "/api/v1/auth/verify", json={"email": email, "code": "123456"}
                )
                assert response.status_code == 200, response.text
                client.headers["X-Daftar-CSRF"] = response.json()["csrf_token"]
            yield clients
    finally:
        with SessionLocal() as db, db.begin():
            workspace_ids = db.scalars(
                select(WorkspaceMember.workspace_id).where(WorkspaceMember.user_id.in_(users))
            ).all()
            db.execute(delete(Project).where(Project.workspace_id.in_(workspace_ids)))
            db.execute(delete(Workspace).where(Workspace.id.in_(workspace_ids)))
            db.execute(delete(User).where(User.id.in_(users)))
            db.execute(delete(AuthRateBucket))
            db.execute(delete(SignInAttempt))
        get_settings.cache_clear()


def workspace(client: TestClient) -> str:
    response = client.post("/api/v1/workspaces", json={"name": "Hackathon"})
    assert response.status_code == 201, response.text
    workspace_id = response.json()["id"]
    client.headers["X-Daftar-Workspace"] = workspace_id
    return str(workspace_id)


def invite(owner: TestClient, workspace_id: str) -> dict[str, Any]:
    response = owner.post(
        f"/api/v1/workspaces/{workspace_id}/invitations", json={"email": "member@example.com"}
    )
    assert response.status_code == 201, response.text
    return dict(response.json())


def test_real_workspace_membership_scopes_projects_runs_approvals_and_streams(
    team_clients: tuple[TestClient, TestClient, TestClient],
) -> None:
    owner, member, outsider = team_clients
    workspace_id = workspace(owner)
    invitation = invite(owner, workspace_id)
    accepted = member.post("/api/v1/invitations/accept", json={"token": invitation["token"]})
    assert accepted.status_code == 200
    assert accepted.json()["role"] == "member"
    assert (
        member.post("/api/v1/invitations/accept", json={"token": invitation["token"]}).status_code
        == 200
    )
    member.headers["X-Daftar-Workspace"] = workspace_id
    outsider.headers["X-Daftar-Workspace"] = workspace_id
    project = owner.post("/api/v1/projects", json={"name": "Demo API"}).json()
    run = owner.post(
        f"/api/v1/projects/{project['id']}/runs",
        headers={"Idempotency-Key": "team-mission"},
        json={"request_text": "Build a tested demo"},
    ).json()["run"]
    assert member.get("/api/v1/projects").json()["items"][0]["id"] == project["id"]
    assert member.get(f"/api/v1/runs/{run['id']}").status_code == 200
    assert outsider.get("/api/v1/projects").status_code == 404
    for path in [
        f"/projects/{project['id']}",
        f"/projects/{project['id']}/agents",
        f"/projects/{project['id']}/runs",
        f"/runs/{run['id']}",
        f"/runs/{run['id']}/plans",
        f"/runs/{run['id']}/events",
    ]:
        assert outsider.get("/api/v1" + path).status_code == 404, path
    assert outsider.post(f"/api/v1/runs/{run['id']}/cancel").status_code == 404
    with SessionLocal() as db, db.begin():
        plan = Plan(
            run_id=uuid.UUID(run["id"]),
            version=1,
            summary="Approval access fixture",
            structured_spec={},
        )
        db.add(plan)
        db.flush()
        approval = Approval(run_id=uuid.UUID(run["id"]), plan_id=plan.id, state="PENDING")
        db.add(approval)
        db.flush()
        approval_id = approval.id
        approved_run = db.get(Run, uuid.UUID(run["id"]))
        assert approved_run is not None
        approved_run.state = "AWAITING_APPROVAL"
    assert (
        outsider.post(
            f"/api/v1/approvals/{approval_id}/decisions",
            headers={"Idempotency-Key": "guess"},
            json={"decision": "approve", "expected_plan_version": 1},
        ).status_code
        == 404
    )
    member_user = member.get("/api/v1/auth/session").json()["user"]["id"]
    decision = member.post(
        f"/api/v1/approvals/{approval_id}/decisions",
        headers={"Idempotency-Key": "team-decision"},
        json={"decision": "approve", "expected_plan_version": 1},
    )
    assert decision.status_code == 200, decision.text
    assert decision.json()["decided_by_user_id"] == member_user
    replay = owner.post(
        f"/api/v1/approvals/{approval_id}/decisions",
        headers={"Idempotency-Key": "team-decision"},
        json={"decision": "approve", "expected_plan_version": 1},
    )
    assert replay.status_code == 409
    cookie = member.cookies.get(AUTH_COOKIE)
    request = Request(
        {"type": "http", "headers": [(b"cookie", f"{AUTH_COOKIE}={cookie}".encode())]}
    )
    with SessionLocal() as db:
        assert stream_access_allowed(db, request, uuid.UUID(run["id"]))
    assert (
        owner.delete(f"/api/v1/workspaces/{workspace_id}/members/{member_user}").status_code == 204
    )
    assert member.get(f"/api/v1/runs/{run['id']}").status_code == 404
    with SessionLocal() as db:
        assert not stream_access_allowed(db, request, uuid.UUID(run["id"]))
    assert (
        member.post("/api/v1/invitations/accept", json={"token": invitation["token"]}).status_code
        == 409
    )


@pytest.mark.parametrize("action", ["project", "run", "cancel", "decide"])
def test_core_mutations_recheck_membership_after_request_authorization(
    team_clients: tuple[TestClient, TestClient, TestClient], action: str
) -> None:
    owner, member, _ = team_clients
    workspace_id = workspace(owner)
    invitation = invite(owner, workspace_id)
    assert (
        member.post("/api/v1/invitations/accept", json={"token": invitation["token"]}).status_code
        == 200
    )
    member.headers["X-Daftar-Workspace"] = workspace_id
    member_id = member.get("/api/v1/auth/session").json()["user"]["id"]
    project = owner.post("/api/v1/projects", json={"name": "Original project"})
    assert project.status_code == 201
    runs_path = f"/api/v1/projects/{project.json()['id']}/runs"
    run = owner.post(
        runs_path,
        headers={"Idempotency-Key": "original-run"},
        json={"request_text": "Plan the original task"},
    )
    assert run.status_code == 201
    run_id = uuid.UUID(run.json()["run"]["id"])
    run_path = f"/api/v1/runs/{run_id}"

    if action == "decide":
        with SessionLocal() as db, db.begin():
            stored_run = db.get(Run, run_id)
            assert stored_run is not None
            stored_run.state = "AWAITING_APPROVAL"
            plan = Plan(run_id=run_id, version=1, summary="Approval fixture", structured_spec={})
            db.add(plan)
            db.flush()
            approval = Approval(run_id=run_id, plan_id=plan.id, state="PENDING")
            db.add(approval)
            db.flush()
        path = f"/api/v1/approvals/{approval.id}/decisions"
        payload = {"decision": "approve", "expected_plan_version": 1}
    elif action == "cancel":
        path, payload = f"{run_path}/cancel", {}
    elif action == "run":
        path, payload = runs_path, {"request_text": "Plan the new task"}
    else:
        path, payload = "/api/v1/projects", {"name": "New project"}

    def revoke_after_authorization(request: Request) -> None:
        authorize_project_request(request)
        assert (
            owner.delete(f"/api/v1/workspaces/{workspace_id}/members/{member_id}").status_code
            == 204
        )

    assert isinstance(member.app, FastAPI)
    member.app.dependency_overrides[authorize_project_request] = revoke_after_authorization
    result = member.post(path, headers={"Idempotency-Key": "racing-write"}, json=payload)
    assert result.status_code == 404, result.text
    assert len(owner.get("/api/v1/projects").json()["items"]) == 1
    assert len(owner.get(runs_path).json()["items"]) == 1
    expected_state = "AWAITING_APPROVAL" if action == "decide" else "QUEUED"
    assert owner.get(run_path).json()["run"]["state"] == expected_state


def test_hosted_planning_admission_is_concurrent_and_workspace_scoped(
    team_clients: tuple[TestClient, TestClient, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(missions, "HOSTED_PLANNING_LIMIT", 1)
    owner, member, outsider = team_clients
    workspace_id = workspace(owner)
    invitation = invite(owner, workspace_id)
    assert (
        member.post("/api/v1/invitations/accept", json={"token": invitation["token"]}).status_code
        == 200
    )
    project = owner.post("/api/v1/projects", json={"name": "Shared"}).json()
    path = f"/api/v1/projects/{project['id']}/runs"
    payload = {"request_text": "Plan a release"}
    barrier = Barrier(2, timeout=5)

    def submit(client: TestClient, key: str) -> tuple[int, str]:
        barrier.wait()
        response = client.post(path, headers={"Idempotency-Key": key}, json=payload)
        if response.status_code == 429:
            assert response.json()["error"]["code"] == "PLANNING_QUEUE_FULL"
        return response.status_code, key

    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(submit, owner, "first")
        second = pool.submit(submit, member, "second")
        results = sorted([first.result(), second.result()])
    assert [code for code, _ in results] == [201, 429]
    _, key = results[0]
    assert owner.post(path, headers={"Idempotency-Key": key}, json=payload).status_code == 200

    workspace(outsider)
    other = outsider.post("/api/v1/projects", json={"name": "Independent"}).json()
    assert (
        outsider.post(
            f"/api/v1/projects/{other['id']}/runs",
            headers={"Idempotency-Key": "other-workspace"},
            json=payload,
        ).status_code
        == 201
    )


def test_full_planning_queue_keeps_a_revision_decision_pending_until_capacity_returns(
    team_clients: tuple[TestClient, TestClient, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(missions, "HOSTED_PLANNING_LIMIT", 1)
    owner, _, _ = team_clients
    workspace(owner)
    project = owner.post("/api/v1/projects", json={"name": "Revision capacity"}).json()
    path = f"/api/v1/projects/{project['id']}/runs"
    original = owner.post(
        path,
        headers={"Idempotency-Key": "original"},
        json={"request_text": "Plan a release"},
    )
    assert original.status_code == 201
    run_id = uuid.UUID(original.json()["run"]["id"])
    with SessionLocal() as db, db.begin():
        run = db.get(Run, run_id)
        assert run is not None
        run.state = "AWAITING_APPROVAL"
        job = db.scalar(select(Job).where(Job.run_id == run_id))
        assert job is not None
        job.state = "SUCCEEDED"
        plan = Plan(run_id=run_id, version=1, summary="Revision fixture", structured_spec={})
        db.add(plan)
        db.flush()
        approval = Approval(run_id=run_id, plan_id=plan.id, state="PENDING")
        db.add(approval)
        db.flush()
    occupying = owner.post(
        path,
        headers={"Idempotency-Key": "occupying"},
        json={"request_text": "Plan another release"},
    )
    assert occupying.status_code == 201
    occupying_id = occupying.json()["run"]["id"]
    decision_url = f"/api/v1/approvals/{approval.id}/decisions"
    decision = {"decision": "request_changes", "expected_plan_version": 1, "feedback": "Add a test"}
    headers = {"Idempotency-Key": "revision"}
    response = owner.post(decision_url, headers=headers, json=decision)
    assert response.status_code == 429
    snapshot = owner.get(f"/api/v1/runs/{run_id}").json()
    assert snapshot["run"]["state"] == "AWAITING_APPROVAL"
    assert snapshot["pending_approval"]["id"] == str(approval.id)
    assert owner.post(f"/api/v1/runs/{occupying_id}/cancel").status_code == 200
    assert owner.post(decision_url, headers=headers, json=decision).status_code == 200
    assert owner.post(decision_url, headers=headers, json=decision).status_code == 200
    assert owner.get(f"/api/v1/runs/{run_id}").json()["run"]["state"] == "QUEUED"


def test_cookie_csrf_revocation_and_local_runtime_boundary(
    team_clients: tuple[TestClient, TestClient, TestClient],
) -> None:
    owner, _, _ = team_clients
    status = owner.get("/api/v1/auth/session")
    assert status.json()["mode"] == "hosted"
    raw_token = owner.cookies.get(AUTH_COOKIE)
    with SessionLocal() as db:
        assert db.get(UserSession, digest(str(raw_token))) is not None
        assert db.get(UserSession, str(raw_token)) is None
    csrf = owner.headers.pop("X-Daftar-CSRF")
    assert owner.post("/api/v1/workspaces", json={"name": "No CSRF"}).status_code == 403
    owner.headers["X-Daftar-CSRF"] = csrf
    assert owner.get("/api/v1/runtime/connection").status_code == 403
    assert owner.post("/api/v1/runtime/session").status_code == 403
    assert owner.get("/api/v1/runtime/auth/callback?state=" + "x" * 24).status_code == 403
    owner.headers["Origin"] = "https://evil.test"
    assert owner.get("/api/v1/auth/session").status_code == 403
    owner.headers["Origin"] = "https://app.test"
    assert owner.post("/api/v1/auth/logout").status_code == 204
    owner.cookies.set(AUTH_COOKIE, str(raw_token))
    assert owner.get("/api/v1/auth/session").json()["user"] is None
    assert owner.post("/api/v1/workspaces", json={"name": "Revoked"}).status_code == 401


@pytest.mark.parametrize("scenario", ["expired", "revoked", "wrong_email", "reissued"])
def test_invitations_cannot_be_reused_or_stolen(
    team_clients: tuple[TestClient, TestClient, TestClient], scenario: str
) -> None:
    owner, member, outsider = team_clients
    workspace_id = workspace(owner)
    invitation = invite(owner, workspace_id)
    if scenario == "expired":
        with SessionLocal() as db, db.begin():
            row = db.get(WorkspaceInvitation, uuid.UUID(invitation["id"]))
            assert row is not None
            row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    elif scenario == "revoked":
        assert (
            owner.delete(
                f"/api/v1/workspaces/{workspace_id}/invitations/{invitation['id']}"
            ).status_code
            == 204
        )
    elif scenario == "reissued":
        invite(owner, workspace_id)
    response = (outsider if scenario == "wrong_email" else member).post(
        "/api/v1/invitations/accept", json={"token": invitation["token"]}
    )
    assert response.status_code == 404
    listing = owner.get(f"/api/v1/workspaces/{workspace_id}").json()["invitations"]
    assert all("token" not in item and "token_hash" not in item for item in listing)


def test_member_cannot_invite_or_remove_owner(
    team_clients: tuple[TestClient, TestClient, TestClient],
) -> None:
    owner, member, _ = team_clients
    workspace_id = workspace(owner)
    token = invite(owner, workspace_id)["token"]
    assert member.post("/api/v1/invitations/accept", json={"token": token}).status_code == 200
    assert (
        member.post(
            f"/api/v1/workspaces/{workspace_id}/invitations", json={"email": "other@example.com"}
        ).status_code
        == 403
    )
    owner_id = owner.get("/api/v1/auth/session").json()["user"]["id"]
    assert owner.delete(f"/api/v1/workspaces/{workspace_id}/members/{owner_id}").status_code == 409
    assert member.delete(f"/api/v1/workspaces/{workspace_id}/members/{owner_id}").status_code == 403


def test_sign_in_rate_limit_is_persisted(
    team_clients: tuple[TestClient, TestClient, TestClient],
) -> None:
    owner, _, _ = team_clients
    for _ in range(5):
        assert (
            owner.post("/api/v1/auth/code", json={"email": "rate@example.com"}).status_code == 202
        )
    assert owner.post("/api/v1/auth/code", json={"email": "rate@example.com"}).status_code == 429


def test_hosted_configuration_fails_closed() -> None:
    with pytest.raises(ValueError, match="HTTPS"):
        Settings(_env_file=None, deployment_mode="hosted", supabase_url="http://example.com")
    with pytest.raises(ValueError, match="publishable"):
        Settings(
            _env_file=None,
            deployment_mode="hosted",
            supabase_url="https://example.com",
            supabase_publishable_key=None,
        )


def test_email_link_callback_is_browser_bound_single_use_and_keeps_invitation(
    team_clients: tuple[TestClient, TestClient, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    from daftar_api.models import SignInAttempt
    from daftar_api.team_api import LOGIN_COOKIE

    owner, member, _ = team_clients
    exchanged: list[str] = []
    user_id = uuid.UUID(owner.get("/api/v1/auth/session").json()["user"]["id"])

    async def exchange(email: str, code: str, verifier: str) -> VerifiedUser:
        assert email == "owner@example.com" and code == "test-grant"
        exchanged.append(verifier)
        return VerifiedUser(user_id, email)

    monkeypatch.setattr(team_identity, "exchange_link", exchange)
    return_to = "/join#" + "a" * 43
    sent = owner.post(
        "/api/v1/auth/code", json={"email": "owner@example.com", "return_to": return_to}
    )
    assert sent.status_code == 202
    nonce = owner.cookies.get(LOGIN_COOKIE)
    assert nonce
    with SessionLocal() as db:
        attempt = db.get(SignInAttempt, digest(nonce))
        assert attempt is not None and len(attempt.code_verifier) >= 43
        verifier = attempt.code_verifier
    wrong_browser = member.get("/api/v1/auth/callback?code=test-grant", follow_redirects=False)
    assert wrong_browser.status_code == 303 and "signin=failed" in wrong_browser.headers["location"]
    assert exchanged == []
    completed = owner.get("/api/v1/auth/callback?code=test-grant", follow_redirects=False)
    assert completed.status_code == 303
    assert completed.headers["location"] == "http://localhost:5175" + return_to
    assert completed.headers["referrer-policy"] == "no-referrer"
    assert exchanged == [verifier]
    assert owner.get("/api/v1/auth/session").json()["user"]["id"] == str(user_id)
    owner.cookies.set(LOGIN_COOKIE, nonce)
    replay = owner.get("/api/v1/auth/callback?code=test-grant", follow_redirects=False)
    assert "signin=failed" in replay.headers["location"] and exchanged == [verifier]
    with SessionLocal() as db:
        attempt = db.get(SignInAttempt, digest(nonce))
        assert attempt is not None and attempt.code_verifier == "" and attempt.used_at is not None


def test_auth_callback_log_redacts_grants() -> None:
    import logging

    from daftar_api.errors import RedactAuthCallbackQuery

    record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        "",
        0,
        '%s - "%s %s HTTP/%s" %d',
        ("127.0.0.1", "GET", "/api/v1/auth/callback?code=private-grant", "1.1", 303),
        None,
    )
    RedactAuthCallbackQuery().filter(record)
    assert "private-grant" not in record.getMessage()


def test_failed_resend_preserves_previous_link_and_exposes_retry_delay(
    team_clients: tuple[TestClient, TestClient, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    from daftar_api.models import SignInAttempt
    from daftar_api.team_api import LOGIN_COOKIE

    owner, _, _ = team_clients
    assert owner.post("/api/v1/auth/code", json={"email": "owner@example.com"}).status_code == 202
    original_cookie = owner.cookies.get(LOGIN_COOKIE)
    assert original_cookie

    async def limited(_email: str, _challenge: str) -> None:
        raise ApiError(429, "AUTH_EMAIL_LIMIT", "Email service limit", retry_after=123)

    monkeypatch.setattr(team_identity, "request_link", limited)
    response = owner.post("/api/v1/auth/code", json={"email": "owner@example.com"})
    assert response.status_code == 429
    assert response.headers["Retry-After"] == "123"
    assert "retry-after" in response.headers["access-control-expose-headers"].lower()
    assert owner.cookies.get(LOGIN_COOKIE) == original_cookie
    with SessionLocal() as db:
        original = db.get(SignInAttempt, digest(original_cookie))
        assert original is not None and original.used_at is None and original.code_verifier
        rows = db.scalars(
            select(SignInAttempt).where(
                SignInAttempt.email == "owner@example.com", SignInAttempt.used_at.is_(None)
            )
        ).all()
        assert len(rows) == 1


def test_github_sign_in_is_opt_in_origin_checked_and_browser_bound(
    team_clients: tuple[TestClient, TestClient, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    import base64
    import hashlib
    from urllib.parse import parse_qs, urlparse

    from daftar_api.models import SignInAttempt
    from daftar_api.team_api import LOGIN_COOKIE

    owner, member, _ = team_clients
    assert owner.get("/api/v1/auth/options").json() == {"github": False}
    assert owner.post("/api/v1/auth/github", json={}).status_code == 503
    monkeypatch.setenv("DAFTAR_AUTH_GITHUB_ENABLED", "true")
    get_settings.cache_clear()
    assert owner.get("/api/v1/auth/options").json() == {"github": True}
    owner.headers["Origin"] = "https://evil.test"
    assert owner.post("/api/v1/auth/github", json={}).status_code == 403
    owner.headers["Origin"] = "https://app.test"
    assert (
        owner.post("/api/v1/auth/github", json={"return_to": "https://evil.test"}).status_code
        == 422
    )
    return_to = "/join#" + "z" * 43
    monkeypatch.setattr(team_identity, "require_auth_available", lambda: None)
    started = owner.post("/api/v1/auth/github", json={"return_to": return_to})
    assert started.status_code == 200, started.text
    url = urlparse(started.json()["authorization_url"])
    assert url.scheme == "https" and url.netloc == "test.supabase.co"
    params = parse_qs(url.query)
    assert params["provider"] == ["github"] and "scopes" not in params
    nonce = owner.cookies.get(LOGIN_COOKIE)
    assert nonce
    with SessionLocal() as db:
        attempt = db.get(SignInAttempt, digest(nonce))
        assert attempt is not None and attempt.provider == "github" and attempt.email == ""
        verifier = attempt.code_verifier
    assert params["code_challenge"] == [
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    ]

    def unavailable() -> None:
        raise ApiError(503, "AUTH_UNAVAILABLE", "Sign-in is temporarily unavailable")

    monkeypatch.setattr(team_identity, "require_auth_available", unavailable)
    failed = owner.post("/api/v1/auth/github", json={})
    assert failed.status_code == 503 and failed.json()["error"]["code"] == "AUTH_UNAVAILABLE"
    assert "set-cookie" not in failed.headers
    with SessionLocal() as db:
        assert len(db.scalars(select(SignInAttempt)).all()) == 1
        attempt = db.get(SignInAttempt, digest(nonce))
        assert attempt is not None and attempt.used_at is None and attempt.code_verifier == verifier

    user_id = uuid.UUID(owner.get("/api/v1/auth/session").json()["user"]["id"])
    exchanges: list[str] = []

    async def exchange(code: str, received_verifier: str) -> VerifiedUser:
        assert code == "oauth-code" and received_verifier == verifier
        exchanges.append(code)
        return VerifiedUser(user_id, "owner@example.com")

    monkeypatch.setattr(team_identity, "exchange_github", exchange)
    assert (
        "signin=failed"
        in member.get("/api/v1/auth/callback?code=oauth-code", follow_redirects=False).headers[
            "location"
        ]
    )
    assert exchanges == []
    finished = owner.get("/api/v1/auth/callback?code=oauth-code", follow_redirects=False)
    assert finished.headers["location"] == "http://localhost:5175" + return_to
    assert len(exchanges) == 1
    owner.cookies.set(LOGIN_COOKIE, nonce)
    assert (
        "signin=failed"
        in owner.get("/api/v1/auth/callback?code=oauth-code", follow_redirects=False).headers[
            "location"
        ]
    )
    assert len(exchanges) == 1
    with SessionLocal() as db:
        attempt = db.get(SignInAttempt, digest(nonce))
        assert attempt is not None and attempt.used_at is not None and attempt.code_verifier == ""


def test_callback_diagnostics_never_log_credentials(
    team_clients: tuple[TestClient, TestClient, TestClient], caplog: pytest.LogCaptureFixture
) -> None:
    import logging

    from daftar_api.team_api import LOGIN_COOKIE

    owner, _, _ = team_clients
    owner.cookies.set(LOGIN_COOKIE, "private-browser-cookie")
    with caplog.at_level(logging.INFO, logger="daftar_api.team_api"):
        response = owner.get(
            "/api/v1/auth/callback?error=private-provider-error&code=private-auth-grant",
            follow_redirects=False,
        )
    assert response.status_code == 303 and "signin=failed" in response.headers["location"]
    diagnostics = "\n".join(
        record.getMessage() for record in caplog.records if record.name == "daftar_api.team_api"
    )
    assert "provider_error=True code_present=True browser_cookie_present=True" in diagnostics
    assert "private-" not in diagnostics


def test_invitation_preview_is_recipient_only_and_does_not_join(
    team_clients: tuple[TestClient, TestClient, TestClient],
) -> None:
    owner, member, outsider = team_clients
    workspace_id = workspace(owner)
    invitation = invite(owner, workspace_id)
    payload = {"token": invitation["token"]}
    for other in (owner, outsider):
        assert other.post("/api/v1/invitations/preview", json=payload).status_code == 404
    preview = member.post("/api/v1/invitations/preview", json=payload)
    assert preview.status_code == 200
    assert preview.json() == {
        "workspace_name": "Hackathon",
        "expires_at": invitation["expires_at"],
        "already_member": False,
    }
    assert member.get(f"/api/v1/workspaces/{workspace_id}").status_code == 404
    assert (
        owner.get(f"/api/v1/workspaces/{workspace_id}").json()["invitations"][0]["accepted_at"]
        is None
    )
    assert member.post("/api/v1/invitations/accept", json=payload).status_code == 200
    assert member.post("/api/v1/invitations/preview", json=payload).json()["already_member"]
    member_id = member.get("/api/v1/auth/session").json()["user"]["id"]
    assert owner.delete(f"/api/v1/workspaces/{workspace_id}/members/{member_id}").status_code == 204
    assert member.post("/api/v1/invitations/preview", json=payload).status_code == 409


@pytest.mark.parametrize("invalid", ["revoked", "expired", "replaced"])
def test_invitation_preview_rejects_unavailable_links(
    team_clients: tuple[TestClient, TestClient, TestClient], invalid: str
) -> None:
    owner, member, _ = team_clients
    workspace_id = workspace(owner)
    invitation = invite(owner, workspace_id)
    if invalid == "expired":
        with SessionLocal() as db, db.begin():
            row = db.get(WorkspaceInvitation, uuid.UUID(invitation["id"]))
            assert row is not None
            row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    elif invalid == "revoked":
        owner.delete(f"/api/v1/workspaces/{workspace_id}/invitations/{invitation['id']}")
    else:
        invite(owner, workspace_id)
    response = member.post("/api/v1/invitations/preview", json={"token": invitation["token"]})
    assert response.status_code == 404


def test_workspace_does_not_invite_existing_members(
    team_clients: tuple[TestClient, TestClient, TestClient],
) -> None:
    owner, member, _ = team_clients
    workspace_id = workspace(owner)
    response = owner.post(
        f"/api/v1/workspaces/{workspace_id}/invitations", json={"email": "owner@example.com"}
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "ALREADY_A_MEMBER"
    token = invite(owner, workspace_id)["token"]
    assert member.post("/api/v1/invitations/accept", json={"token": token}).status_code == 200
    response = owner.post(
        f"/api/v1/workspaces/{workspace_id}/invitations", json={"email": "member@example.com"}
    )
    assert response.status_code == 409
