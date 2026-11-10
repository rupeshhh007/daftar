from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from cryptography.fernet import Fernet
from daftar_api.config import Settings, get_settings
from daftar_api.db import SessionLocal
from daftar_api.models import LOCAL_WORKSPACE_ID, ProviderConnection, Run, WorkspaceMember
from pydantic import ValidationError
from sqlalchemy import select
from test_github import github_team as github_team
from test_team import team_clients as team_clients


def test_workspace_mode_requires_protected_storage_and_no_operator_account() -> None:
    with pytest.raises(ValidationError, match="protected database credential vault"):
        Settings(_env_file=None, planning_provider="workspace")
    with pytest.raises(ValidationError, match="not operator accounts"):
        Settings(
            _env_file=None,
            planning_provider="workspace",
            planning_account_id=uuid.uuid4(),
            runtime_credential_backend="encrypted_database",
            runtime_provider_token_key="fixture",
        )


def test_hosted_missions_pin_roles_and_reject_missing_revoked_or_foreign_accounts(
    github_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from daftar_api.models import AgentProviderAssignment

    owner, _, _, wid, pid, _ = github_team
    monkeypatch.setenv("DAFTAR_PLANNING_PROVIDER", "workspace")
    monkeypatch.setenv("DAFTAR_RUNTIME_CREDENTIAL_BACKEND", "encrypted_database")
    monkeypatch.setenv("DAFTAR_RUNTIME_PROVIDER_TOKEN_KEY", Fernet.generate_key().decode())
    get_settings.cache_clear()
    try:
        url = f"/api/v1/projects/{pid}/runs"
        payload = {"request_text": "Hosted planning fixture; no external inference"}

        def submit(key: str) -> Any:
            return owner.post(url, json=payload, headers={"Idempotency-Key": key})

        missing = submit("missing-roles")
        assert missing.status_code == 409
        assert missing.json()["error"]["code"] == "AGENT_SETUP_REQUIRED"
        account = uuid.uuid4()
        with SessionLocal() as db, db.begin():
            owner_id = db.scalar(
                select(WorkspaceMember.user_id).where(
                    WorkspaceMember.workspace_id == uuid.UUID(wid), WorkspaceMember.role == "owner"
                )
            )
            assert owner_id is not None
            db.add(
                ProviderConnection(
                    id=account,
                    workspace_id=uuid.UUID(wid),
                    owner_id=owner_id,
                    provider_id="chatgpt_plan",
                    label="Fixture account",
                    model="fixture-model",
                    state="CONNECTED",
                    verified_at=datetime.now(UTC),
                )
            )
            policy = {
                "account_id": str(account),
                "provider_id": "chatgpt_plan",
                "model": "fixture-model",
            }
            db.add(
                AgentProviderAssignment(
                    workspace_id=uuid.UUID(wid),
                    role="MANAGER",
                    provider_policy=policy,
                    revision=1,
                    updated_by=owner_id,
                )
            )
        missing = submit("missing-roles")
        assert missing.status_code == 409 and "Product Manager" in missing.text
        with SessionLocal() as db, db.begin():
            db.add(
                AgentProviderAssignment(
                    workspace_id=uuid.UUID(wid),
                    role="PRODUCT_MANAGER",
                    provider_policy=policy,
                    revision=1,
                    updated_by=owner_id,
                )
            )
        created = submit("missing-roles")
        assert created.status_code == 201, created.text
        run_id = uuid.UUID(created.json()["run"]["id"])
        with SessionLocal() as db, db.begin():
            assignment = db.get(AgentProviderAssignment, (uuid.UUID(wid), "MANAGER"))
            assert assignment is not None
            assignment.provider_policy = {**policy, "account_id": str(uuid.uuid4())}
        assert submit("missing-roles").status_code == 200
        assert submit("no-fallback").json()["error"]["code"] == "PROVIDER_DISCONNECTED"
        with SessionLocal() as db, db.begin():
            run = db.get(Run, run_id)
            assert run and run.provider_policies and run.provider_policies["MANAGER"] == policy
            assignment = db.get(AgentProviderAssignment, (uuid.UUID(wid), "MANAGER"))
            connection = db.get(ProviderConnection, account)
            assert assignment and connection
            assignment.provider_policy = policy
            connection.workspace_id = LOCAL_WORKSPACE_ID
        assert submit("foreign-account").json()["error"]["code"] == "PROVIDER_DISCONNECTED"
        with SessionLocal() as db, db.begin():
            connection = db.get(ProviderConnection, account)
            assert connection
            connection.workspace_id, connection.state = uuid.UUID(wid), "DISCONNECTED"
        assert submit("revoked-account").json()["error"]["code"] == "PROVIDER_DISCONNECTED"
    finally:
        get_settings.cache_clear()
