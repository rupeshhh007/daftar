from __future__ import annotations

import asyncio
import json
import os
import time
import uuid
from pathlib import Path
from typing import Any

from daftar_api.codex_runtime import CodexAppServer, CodingRuntime, _redact
from daftar_api.config import Settings
from daftar_api.domain import CodingEventType


class RecordingManager:
    def __init__(self) -> None:
        self.events: list[tuple[CodingEventType, dict[str, Any]]] = []
        self.protocol_ids: list[tuple[str, str | None]] = []

    async def handle_approval_request(
        self, process: CodexAppServer, message: dict[str, Any]
    ) -> None:
        await process.respond(message["id"], {"decision": "decline"})

    def persist_event(
        self, session_id: uuid.UUID, event_type: CodingEventType, payload: dict[str, Any]
    ) -> None:
        del session_id
        self.events.append((event_type, payload))

    def persist_protocol_ids(
        self, session_id: uuid.UUID, thread_id: str, turn_id: str | None
    ) -> None:
        del session_id
        self.protocol_ids.append((thread_id, turn_id))

    def persist_item(self, session_id: uuid.UUID, notification: str, item: dict[str, Any]) -> None:
        del session_id, notification, item


def test_codex_app_server_initializes_runs_turn_and_streams(tmp_path: Path, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    fake_codex = tmp_path / "fake-codex"
    args_file = tmp_path / "args.txt"
    script = """#!/usr/bin/python3
import json
import sys
from pathlib import Path

Path(__ARGS_FILE__).write_text(json.dumps(sys.argv), encoding="utf-8")

for line in sys.stdin:
    message = json.loads(line)
    method = message.get("method")
    if method == "initialize":
        print(json.dumps({"id": message["id"], "result": {"userAgent": "fake"}}), flush=True)
    elif method == "thread/start":
        response = {"id": message["id"], "result": {"thread": {"id": "thr_test"}}}
        print(json.dumps(response), flush=True)
    elif method == "turn/start":
        response = {
            "id": message["id"],
            "result": {"turn": {"id": "turn_test", "status": "inProgress"}},
        }
        print(json.dumps(response), flush=True)
        delta = {"method": "item/agentMessage/delta", "params": {"delta": "done"}}
        print(json.dumps(delta), flush=True)
        completed = {
            "method": "turn/completed",
            "params": {"turn": {"id": "turn_test", "status": "completed"}},
        }
        print(json.dumps(completed), flush=True)
    elif method == "turn/interrupt":
        print(json.dumps({"id": message["id"], "result": {}}), flush=True)
""".replace("__ARGS_FILE__", repr(str(args_file)))
    fake_codex.write_text(
        script,
        encoding="utf-8",
    )
    os.chmod(fake_codex, 0o700)
    workspace = tmp_path / "workspace"
    workspace.mkdir()
    settings = Settings(runtime_codex_binary=str(fake_codex), runtime_data_dir=tmp_path / "data")
    monkeypatch.setattr("daftar_api.codex_runtime.get_settings", lambda: settings)
    manager = RecordingManager()

    async def run() -> CodexAppServer:
        process = CodexAppServer(
            uuid.uuid4(),
            workspace,
            "gpt-test",
            "read_only",
            "oauth-token",
            manager,  # type: ignore[arg-type]
        )
        await process.start("Inspect the repository")
        await asyncio.wait_for(process.completed.wait(), timeout=5)
        await process.stop()
        return process

    process = asyncio.run(run())
    assert process.thread_id == "thr_test"
    assert process.turn_id == "turn_test"
    assert process.turn_status == "completed"
    assert process.final_message == "done"
    assert manager.events == [(CodingEventType.AGENT_MESSAGE_DELTA, {"delta": "done"})]
    assert manager.protocol_ids == [("thr_test", None), ("thr_test", "turn_test")]
    args = json.loads(args_file.read_text(encoding="utf-8"))
    assert 'shell_environment_policy.exclude=["ACCESS_TOKEN"]' in args


def test_stop_all_includes_queued_tasks() -> None:
    async def run() -> tuple[uuid.UUID, list[uuid.UUID]]:
        cancelled: list[uuid.UUID] = []

        class RecordingRuntime(CodingRuntime):
            async def cancel(self, target: uuid.UUID) -> None:
                cancelled.append(target)

        runtime = RecordingRuntime()
        session_id = uuid.uuid4()
        sleeper = asyncio.create_task(asyncio.sleep(60))
        runtime.tasks[session_id] = sleeper
        await runtime.stop_all()
        sleeper.cancel()
        await asyncio.gather(sleeper, return_exceptions=True)
        return session_id, cancelled

    session_id, cancelled = asyncio.run(run())
    assert cancelled == [session_id]


def test_stop_terminates_the_app_server_process_group(tmp_path: Path) -> None:
    child_pid_file = tmp_path / "child.pid"

    async def run() -> int:
        manager = RecordingManager()
        server = CodexAppServer(
            uuid.uuid4(),
            tmp_path,
            "gpt-test",
            "read_only",
            "oauth-token",
            manager,  # type: ignore[arg-type]
        )
        server.process = await asyncio.create_subprocess_exec(
            "/bin/sh",
            "-c",
            f"sleep 60 & echo $! > {child_pid_file}; wait",
            start_new_session=True,
        )
        server.process_group_id = server.process.pid
        for _ in range(100):
            if child_pid_file.exists():
                break
            await asyncio.sleep(0.01)
        child_pid = int(child_pid_file.read_text(encoding="utf-8"))
        await server.stop()
        return child_pid

    child_pid = asyncio.run(run())
    for _ in range(100):
        try:
            os.kill(child_pid, 0)
        except ProcessLookupError:
            break
        time.sleep(0.01)
    else:
        raise AssertionError("child process survived app-server cancellation")


def test_event_redaction_removes_credentials_and_reasoning() -> None:
    payload = _redact(
        {
            "authorization": "Bearer secret-token",
            "output": "request used Bearer another-secret and sk-test-secret",
            "type": "reasoning",
            "content": "private chain of thought",
        }
    )
    assert payload["authorization"] == "[REDACTED]"
    assert "secret-token" not in str(payload)
    assert "another-secret" not in str(payload)
    assert "sk-test-secret" not in str(payload)
    assert "content" not in payload
