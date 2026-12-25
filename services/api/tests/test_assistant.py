from __future__ import annotations

import json
import threading
import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any

import pytest
from daftar_api.db import SessionLocal
from daftar_api.models import AssistantMessage, BuildWorkerPresence, Run
from daftar_worker import assistant_worker as module
from daftar_worker.assistant_worker import AssistantReply, AssistantWorker
from sqlalchemy import select
from test_github import github_team as github_team
from test_team import team_clients as team_clients
from test_team_builds import build_team as build_team


@pytest.fixture
def assistant_team(build_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch) -> tuple[Any, ...]:
    state: dict[str, Any] = {"calls": [], "on_generate": None}
    with SessionLocal() as db, db.begin():
        presence = db.get(BuildWorkerPresence, uuid.UUID(build_team[3]))
        assert presence
        presence.assistant_last_seen = datetime.now(UTC)

    class Provider:
        def start_run(self) -> None:
            pass

        def _generate(self, prompt: str, schema: Any) -> Any:
            assert schema is AssistantReply
            state["calls"].append(json.loads(prompt.split("CONVERSATION_JSON:\n", 1)[1]))
            if state["on_generate"]:
                state["on_generate"]()
            return SimpleNamespace(
                value=AssistantReply(
                    answer="**Fixture response**\n\n```ts\nconst x = 1;\n```",
                    mission_draft="Implement the explicitly requested fixture feature",
                )
            )

    def provider(*args: Any, **kwargs: Any) -> Provider:
        assert kwargs["policy"]["provider_id"] == "chatgpt_plan"
        kwargs["authorize"]()
        return Provider()

    monkeypatch.setattr(module, "subscription_provider", provider)
    return (*build_team, state)


def create(team: tuple[Any, ...], client: Any = None, key: str = "chat-fixture") -> dict[str, Any]:
    result = (client or team[0]).post(
        f"/api/v1/workspaces/{team[3]}/assistant/conversations",
        json={"project_id": team[4], "idempotency_key": key},
    )
    assert result.status_code == 200, result.text
    return dict(result.json())


def send(
    team: tuple[Any, ...],
    chat: dict[str, Any],
    *,
    client: Any = None,
    key: str = "message-fixture",
    content: str = "Plan a fixture feature",
) -> Any:
    return (client or team[0]).post(
        f"/api/v1/workspaces/{team[3]}/assistant/conversations/{chat['id']}/messages",
        json={"content": content, "idempotency_key": key},
    )


def test_assistant_is_private_scoped_idempotent_and_uses_chatgpt_without_launching_work(
    assistant_team: tuple[Any, ...],
) -> None:
    team = assistant_team
    chat = create(team)
    assert create(team)["id"] == chat["id"]
    root = f"/api/v1/workspaces/{team[3]}/assistant"
    assert team[1].get(f"{root}/conversations/{chat['id']}").status_code == 404
    assert team[1].get(f"{root}/conversations").json()["items"] == []
    assert team[2].get(f"{root}/conversations/{chat['id']}").status_code == 404
    assert team[1].get(root + "/status").json()["provider"] == "chatgpt_plan"
    result = send(team, chat)
    assert result.status_code == 200, result.text
    assert send(team, chat).json() == result.json()
    assert send(team, chat, content="A changed message").status_code == 409
    assert send(team, chat, key="another-message").status_code == 409
    with SessionLocal() as db:
        run_ids = set(db.scalars(select(Run.id)).all())
    assert AssistantWorker(threading.Event()).run_once()
    stored = team[0].get(f"{root}/conversations/{chat['id']}").json()
    assert [m["seq"] for m in stored["messages"]] == [1, 2]
    assert stored["messages"][1]["state"] == "COMPLETED"
    assert "Fixture response" in stored["messages"][1]["body"]
    assert team[-1]["calls"][0]["project"]["name"]
    with SessionLocal() as db:
        assert set(db.scalars(select(Run.id)).all()) == run_ids


def test_cancel_fences_late_reply_and_new_history_omits_the_cancelled_turn(
    assistant_team: tuple[Any, ...],
) -> None:
    team = assistant_team
    chat = create(team)
    queued = send(team, chat, content="cancelled secret instruction").json()
    identity = queued["messages"][-1]["id"]
    root = f"/api/v1/workspaces/{team[3]}/assistant/conversations/{chat['id']}"
    team[-1]["on_generate"] = lambda: team[0].post(f"{root}/messages/{identity}/cancel")
    assert AssistantWorker(threading.Event()).run_once()
    stopped = team[0].get(root).json()["messages"][-1]
    assert stopped["state"] == "CANCELLED" and not stopped["body"]
    team[-1]["on_generate"] = None
    assert send(team, chat, key="next-message", content="New request").status_code == 200
    assert AssistantWorker(threading.Event()).run_once()
    assert team[-1]["calls"][-1]["messages"] == [{"role": "user", "content": "New request"}]


def test_expired_chat_lease_is_interrupted_without_replaying_inference(
    assistant_team: tuple[Any, ...],
) -> None:
    team = assistant_team
    chat = create(team)
    queued = send(team, chat).json()
    identity = uuid.UUID(queued["messages"][-1]["id"])
    with SessionLocal() as db, db.begin():
        message = db.get(AssistantMessage, identity)
        assert message
        message.state, message.lease_token = "RUNNING", uuid.uuid4()
        message.lease_until = datetime.now(UTC) - timedelta(seconds=1)
    assert not AssistantWorker(threading.Event()).run_once()
    with SessionLocal() as db:
        message = db.get(AssistantMessage, identity)
        assert message and message.state == "INTERRUPTED" and message.lease_token is None
    assert not team[-1]["calls"]


def test_provider_errors_are_redacted_and_offline_chat_does_not_accept_work(
    assistant_team: tuple[Any, ...],
) -> None:
    from daftar_worker.provider import ProviderError

    team = assistant_team
    chat = create(team)
    with SessionLocal() as db, db.begin():
        presence = db.get(BuildWorkerPresence, uuid.UUID(team[3]))
        assert presence
        presence.assistant_last_seen = datetime.now(UTC) - timedelta(minutes=1)
    assert send(team, chat).status_code == 503
    with SessionLocal() as db, db.begin():
        presence = db.get(BuildWorkerPresence, uuid.UUID(team[3]))
        assert presence
        presence.assistant_last_seen = datetime.now(UTC)
    queued = send(team, chat).json()

    def fail() -> None:
        raise ProviderError(
            "REAUTHENTICATION_REQUIRED", "private credential in upstream error", transient=False
        )

    team[-1]["on_generate"] = fail
    assert AssistantWorker(threading.Event()).run_once()
    result = team[0].get(f"/api/v1/workspaces/{team[3]}/assistant/conversations/{chat['id']}")
    assert result.json()["messages"][-1]["error_code"] == "REAUTHENTICATION_REQUIRED"
    assert "private credential" not in result.text
    assert queued["messages"][-1]["state"] == "QUEUED"


def test_removed_member_cannot_start_a_queued_reply_or_read_private_history(
    assistant_team: tuple[Any, ...],
) -> None:
    team = assistant_team
    chat = create(team, client=team[1])
    queued = send(team, chat, client=team[1]).json()
    user_id = team[1].get("/api/v1/auth/session").json()["user"]["id"]
    assert team[0].delete(f"/api/v1/workspaces/{team[3]}/members/{user_id}").status_code == 204
    assert AssistantWorker(threading.Event()).run_once()
    assert not team[-1]["calls"]
    assert (
        team[1]
        .get(f"/api/v1/workspaces/{team[3]}/assistant/conversations/{chat['id']}")
        .status_code
        == 404
    )
    with SessionLocal() as db:
        message = db.get(AssistantMessage, uuid.UUID(queued["messages"][-1]["id"]))
        assert message and message.state == "FAILED" and not message.body


def test_chat_context_and_csrf_fail_closed_without_queuing_more_work(
    assistant_team: tuple[Any, ...],
) -> None:
    team = assistant_team
    chat = create(team)
    url = f"/api/v1/workspaces/{team[3]}/assistant/conversations/{chat['id']}/messages"
    body = {"content": "Private fixture question", "idempotency_key": "csrf-message-fixture"}
    assert team[0].post(url, json=body, headers={"X-Daftar-CSRF": "wrong"}).status_code == 403
    assert team[0].post(url, json={**body, "content": "x" * 8001}).status_code == 422
    with SessionLocal() as db, db.begin():
        db.add_all(
            [
                AssistantMessage(
                    conversation_id=uuid.UUID(chat["id"]),
                    seq=index + 1,
                    role="assistant",
                    state="COMPLETED",
                    body="x" * 20000,
                )
                for index in range(3)
            ]
        )
    assert send(team, chat).status_code == 409
    assert not team[-1]["calls"]


@pytest.mark.parametrize("limit", ["user_hour", "workspace_queue"])
def test_assistant_enforces_request_limits_before_inference(
    assistant_team: tuple[Any, ...], limit: str
) -> None:
    team = assistant_team
    chat = create(team)
    if limit == "user_hour":
        with SessionLocal() as db, db.begin():
            for index in range(30):
                db.add(
                    AssistantMessage(
                        conversation_id=uuid.UUID(chat["id"]),
                        seq=index + 1,
                        role="user",
                        state="COMPLETED",
                        body="Fixture request",
                        idempotency_key=f"fixture-{index}",
                    )
                )
    else:
        for index in range(4):
            queued_chat = create(team, key=f"queued-chat-{index}")
            assert send(team, queued_chat, key=f"queued-message-{index}").status_code == 200
    result = send(team, chat)
    assert result.status_code == 429
    assert result.json()["error"]["code"] == "ASSISTANT_RATE_LIMIT"
    assert not team[-1]["calls"]


def test_chat_only_workspace_needs_own_connection_and_explicit_scope(
    assistant_team: tuple[Any, ...], monkeypatch: pytest.MonkeyPatch
) -> None:
    from daftar_api.config import get_settings
    from daftar_api.models import (
        LOCAL_WORKSPACE_ID,
        AgentProviderAssignment,
        ProviderConnection,
        WorkspaceMember,
    )

    team = assistant_team
    wid = uuid.UUID(team[3])
    root = f"/api/v1/workspaces/{wid}/assistant"
    settings = get_settings()
    monkeypatch.setattr(settings, "planning_workspace_id", LOCAL_WORKSPACE_ID)
    assert not team[0].get(root + "/status").json()["configured"]
    monkeypatch.setattr(settings, "assistant_workspace_ids", frozenset({wid, uuid.uuid4()}))
    assert not team[0].get(root + "/status").json()["configured"]
    account = uuid.uuid4()
    with SessionLocal() as db, db.begin():
        owner = db.scalar(
            select(WorkspaceMember.user_id).where(
                WorkspaceMember.workspace_id == wid, WorkspaceMember.role == "owner"
            )
        )
        assert owner
        db.add(
            ProviderConnection(
                id=account,
                workspace_id=wid,
                owner_id=owner,
                provider_id="chatgpt_plan",
                label="Fixture",
                model="fixture",
                state="CONNECTED",
                verified_at=datetime.now(UTC),
            )
        )
        db.add(
            AgentProviderAssignment(
                workspace_id=wid,
                role="MANAGER",
                revision=1,
                updated_by=owner,
                provider_policy={
                    "provider_id": "chatgpt_plan",
                    "account_id": str(account),
                    "model": "fixture",
                },
            )
        )
    worker = AssistantWorker(threading.Event())
    worker.presence()
    assert team[0].get(root + "/status").json()["configured"]
    chat = create(team)
    assert send(team, chat).status_code == 200
    monkeypatch.setattr(settings, "assistant_workspace_ids", frozenset())
    assert not team[0].get(root + "/status").json()["configured"]
    assert not AssistantWorker(threading.Event()).run_once()
    monkeypatch.setattr(settings, "assistant_workspace_ids", frozenset({wid}))
    assert worker.run_once()
    assert len(team[-1]["calls"]) == 1
    assert settings.planning_workspace_id == LOCAL_WORKSPACE_ID
