from __future__ import annotations

import uuid
from typing import Any

from daftar_api.db import SessionLocal
from daftar_api.models import ProviderConnection, Run
from daftar_api.provider_accounts import register_native_account
from test_github import github_team as github_team
from test_team import team_clients as team_clients
from test_team_builds import build_team as build_team


def connection(team: tuple[Any, ...]) -> uuid.UUID:
    identity = uuid.uuid4()
    with SessionLocal() as db, db.begin():
        register_native_account(
            db, uuid.UUID(team[3]), identity, "claude_subscription", "fixture-model"
        )
    return identity


def test_owner_only_account_catalog_and_revisioned_assignments(build_team: tuple[Any, ...]) -> None:
    owner, member, outsider, wid, *_ = build_team
    account_id = connection(build_team)
    url = f"/api/v1/workspaces/{wid}/agent-providers"
    preflight = owner.options(
        url + "/ENGINEER",
        headers={
            "Origin": "https://app.test",
            "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers": "content-type,x-daftar-csrf,x-daftar-workspace",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers["access-control-allow-origin"] == "https://app.test"
    assert member.get(url).status_code == 403
    assert outsider.get(url).status_code == 404
    catalog = owner.get(url)
    assert catalog.status_code == 200
    assert catalog.headers["cache-control"] == "no-store"
    assert catalog.json()["accounts"][0]["account_id"] == str(account_id)
    body = {
        "account_id": str(account_id),
        "provider_id": "claude_subscription",
        "model": "fixture-model",
        "expected_revision": 0,
    }
    saved = owner.put(url + "/MANAGER", json=body)
    assert saved.status_code == 200, saved.text
    assert saved.json()["agents"][0]["revision"] == 1
    assert owner.put(url + "/MANAGER", json=body).json() == saved.json()
    wrong = {**body, "account_id": str(uuid.uuid4())}
    assert owner.put(url + "/PRODUCT_MANAGER", json=wrong).status_code == 404
    assert member.put(url + "/PRODUCT_MANAGER", json=body).status_code == 403


def test_new_missions_pin_role_accounts_and_do_not_follow_later_changes(
    build_team: tuple[Any, ...],
) -> None:
    owner, _, _, wid, pid, *_ = build_team
    first, second = connection(build_team), connection(build_team)
    url = f"/api/v1/workspaces/{wid}/agent-providers/MANAGER"
    body = {
        "account_id": str(first),
        "provider_id": "claude_subscription",
        "model": "fixture-model",
        "expected_revision": 0,
    }
    assert owner.put(url, json=body).status_code == 200
    mission = owner.post(
        f"/api/v1/projects/{pid}/runs",
        headers={"Idempotency-Key": "role-policy-fixture"},
        json={"request_text": "Explicit planning fixture"},
    )
    assert mission.status_code == 201
    run_id = uuid.UUID(mission.json()["run"]["id"])
    assert (
        owner.put(url, json={**body, "account_id": str(second), "expected_revision": 1}).status_code
        == 200
    )
    with SessionLocal() as db:
        run = db.get(Run, run_id)
        assert run is not None and run.provider_policies is not None
        assert run.provider_policies["MANAGER"]["account_id"] == str(first)
        assert run.provider_policies["PRODUCT_MANAGER"]["provider_id"] == "chatgpt_plan"
    assert owner.put(url, json=body).status_code == 409
    with SessionLocal() as db, db.begin():
        row = db.get(ProviderConnection, second)
        assert row is not None
        row.state = "DISCONNECTED"
    repeated = owner.post(
        f"/api/v1/projects/{pid}/runs",
        headers={"Idempotency-Key": "role-policy-fixture"},
        json={"request_text": "Explicit planning fixture"},
    )
    assert repeated.status_code == 200 and repeated.json()["run"]["id"] == str(run_id)
    denied = owner.post(
        f"/api/v1/projects/{pid}/runs",
        headers={"Idempotency-Key": "disconnected-role-fixture"},
        json={"request_text": "Do not silently switch provider"},
    )
    assert denied.status_code == 409 and denied.json()["error"]["code"] == "PROVIDER_DISCONNECTED"


def test_codex_is_engineering_only_and_routes_a_consented_build_through_its_adapter(
    build_team: tuple[Any, ...],
    monkeypatch: Any,
) -> None:
    from datetime import UTC, datetime, timedelta

    from daftar_api.config import get_settings
    from daftar_api.models import RuntimeAccount
    from daftar_worker.chatgpt_provider import ChatGPTPlanningProvider
    from daftar_worker.codex_provider import CodexSourceProvider
    from daftar_worker.team_build_worker import TeamBuildWorker

    owner, _, _, wid, pid, state, plan = build_team
    settings = get_settings()
    with SessionLocal() as db, db.begin():
        db.add(
            RuntimeAccount(
                id=settings.planning_account_id,
                issuer="fixture",
                subject=str(settings.planning_account_id),
                client_id="fixture",
                state="CONNECTED",
                expires_at=datetime.now(UTC) + timedelta(hours=1),
            )
        )
    try:
        monkeypatch.setattr(
            "daftar_api.provider_accounts.shutil.which", lambda _: "/official/codex"
        )
        url = f"/api/v1/workspaces/{wid}/agent-providers"
        catalog = owner.get(url).json()
        codex = next(
            account
            for account in catalog["accounts"]
            if account["provider_id"] == "codex_chatgpt_plan"
        )
        body = {key: codex[key] for key in ("provider_id", "account_id", "model")}
        body["expected_revision"] = 0
        assert owner.put(url + "/MANAGER", json=body).status_code == 422
        assert owner.put(url + "/ENGINEER", json=body).status_code == 200
        calls = []
        fixture = ChatGPTPlanningProvider._generate

        def generate(self: Any, prompt: Any, schema: Any) -> Any:
            calls.append(self.name)
            return fixture(self, prompt, schema)

        monkeypatch.setattr(CodexSourceProvider, "_generate", generate)
        build_url = f"/api/v1/projects/{pid}/builds"
        request = {"plan_id": plan, "idempotency_key": "codex-explicit-destination"}
        assert owner.post(build_url, json=request).status_code == 409
        created = owner.post(build_url, json={**request, "provider_id": "codex_chatgpt_plan"})
        assert created.status_code == 200, created.text
        assert TeamBuildWorker().run_once()
        result = owner.get(f"/api/v1/team-builds/{created.json()['id']}").json()
        assert result["state"] == "REVIEW" and result["provider_id"] == "codex_chatgpt_plan"
        assert result["model"] == settings.planning_model
        assert calls == ["codex_chatgpt_plan", "codex_chatgpt_plan"]
        assert state["model_calls"] == ["BuildFileSelection", "GeneratedChanges"]
    finally:
        from sqlalchemy import delete

        with SessionLocal() as db, db.begin():
            db.execute(
                delete(RuntimeAccount).where(RuntimeAccount.id == settings.planning_account_id)
            )
