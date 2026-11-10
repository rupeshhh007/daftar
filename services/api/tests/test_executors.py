from __future__ import annotations

import asyncio
import json
import os
import time
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace

import pytest
from daftar_api.config import Settings
from daftar_api.errors import ApiError
from daftar_api.execution_service import recommendation_rows
from daftar_api.executors import (
    AntigravityExecutor,
    AntigravityProcess,
    CodexExecutor,
    ExecutorCapabilities,
)


def capability(
    provider_id: str, *, available: bool = True, read_only: bool = True
) -> ExecutorCapabilities:
    return ExecutorCapabilities(
        provider_id=provider_id,
        display_name=provider_id.title(),
        enabled=True,
        installed=True,
        authenticated=True,
        available=available,
        read_only_supported=read_only,
        workspace_write_supported=True,
        streaming_events_supported=True,
        human_approvals_supported=provider_id == "codex",
        network_control_supported=True if provider_id == "codex" else None,
        cancellation_supported=True,
        known_version="1.0",
        availability_reason=None if available else "temporarily unavailable",
        usage_information="Unavailable",
    )


def test_routing_is_deterministic_and_does_not_invoke_a_model() -> None:
    providers = [capability("codex"), capability("antigravity", read_only=False)]
    selected, rows = recommendation_rows(
        providers,
        task="Build a React browser interface",
        mode="workspace_write",
        preferred_provider=None,
        write_approved=True,
    )
    assert selected == "antigravity"
    assert {str(row["provider_id"]) for row in rows} == {"codex", "antigravity"}

    selected, _ = recommendation_rows(
        providers,
        task="Analyze the SQL transaction boundaries",
        mode="read_only",
        preferred_provider=None,
        write_approved=True,
    )
    assert selected == "codex"


def test_unavailable_preference_falls_back_to_compatible_provider() -> None:
    providers = [capability("codex"), replace(capability("antigravity"), available=False)]
    selected, _ = recommendation_rows(
        providers,
        task="Frontend CSS cleanup",
        mode="workspace_write",
        preferred_provider="antigravity",
        write_approved=True,
    )
    assert selected == "codex"


def test_antigravity_missing_is_truthful(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings(runtime_antigravity_enabled=True)
    monkeypatch.setattr("daftar_api.executors.get_settings", lambda: settings)
    monkeypatch.setattr("daftar_api.executors.shutil.which", lambda _binary: None)
    result = asyncio.run(AntigravityExecutor().capabilities())
    assert result.installed is False
    assert result.available is False
    assert result.authenticated is None
    assert result.read_only_supported is False


def test_codex_installation_is_not_authentication(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = Settings(runtime_codex_binary="codex-test")
    monkeypatch.setattr("daftar_api.executors.get_settings", lambda: settings)
    monkeypatch.setattr("daftar_api.executors.shutil.which", lambda _binary: "/bin/codex-test")

    async def version(_binary: str) -> str:
        return "codex 1.0"

    monkeypatch.setattr("daftar_api.executors._version", version)
    result = asyncio.run(CodexExecutor().capabilities(authenticated=False))
    assert result.installed is True
    assert result.available is False
    assert "authorized" in str(result.availability_reason)


def _fake_agy(tmp_path: Path, lines: list[object], exit_code: int = 0) -> Path:
    executable = tmp_path / "agy"
    encoded = json.dumps(lines)
    script = f"""#!/usr/bin/python3
import json
import sys
for item in json.loads({encoded!r}):
    print(item if isinstance(item, str) else json.dumps(item), flush=True)
sys.exit({exit_code})
"""
    executable.write_text(script, encoding="utf-8")
    os.chmod(executable, 0o700)
    return executable


def test_antigravity_requires_structured_terminal_success(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = _fake_agy(
        tmp_path,
        [
            {"type": "init", "cwd": str(tmp_path)},
            {"type": "step_update", "step_type": "agent_response", "text_delta": "done"},
            {"type": "result", "status": "SUCCESS", "response": "finished"},
        ],
    )
    settings = Settings(runtime_antigravity_binary=str(fake), runtime_session_duration_seconds=60)
    monkeypatch.setattr("daftar_api.executors.get_settings", lambda: settings)
    process = AntigravityProcess(tmp_path, "Inspect safely")
    result = asyncio.run(process.run())
    assert result.status == "COMPLETED"
    assert result.response == "finished"
    assert "--dangerously-skip-permissions" not in process.arguments()
    assert process.arguments()[:3] == [str(fake), "-p", "Inspect safely"]


def test_antigravity_soft_tool_denial_is_not_success(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = _fake_agy(
        tmp_path,
        [
            {
                "type": "step_update",
                "step_type": "tool",
                "tool_info": {"name": "terminal", "state": "DENIED"},
            },
            {"type": "result", "status": "SUCCESS", "response": "partial"},
        ],
    )
    monkeypatch.setattr(
        "daftar_api.executors.get_settings",
        lambda: Settings(runtime_antigravity_binary=str(fake)),
    )
    result = asyncio.run(AntigravityProcess(tmp_path, "Change code").run())
    assert result.status == "FAILED"
    assert result.soft_failure is True


def test_antigravity_malformed_or_missing_terminal_is_indeterminate(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = _fake_agy(tmp_path, [{"type": "init"}])
    monkeypatch.setattr(
        "daftar_api.executors.get_settings",
        lambda: Settings(runtime_antigravity_binary=str(fake)),
    )
    result = asyncio.run(AntigravityProcess(tmp_path, "Inspect").run())
    assert result.status == "INDETERMINATE"

    malformed = _fake_agy(tmp_path, ["not-json"])
    monkeypatch.setattr(
        "daftar_api.executors.get_settings",
        lambda: Settings(runtime_antigravity_binary=str(malformed)),
    )
    with pytest.raises(ApiError, match="Malformed provider event"):
        asyncio.run(AntigravityProcess(tmp_path, "Inspect").run())


def test_antigravity_environment_does_not_inherit_credentials(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    output = tmp_path / "environment.json"
    fake = tmp_path / "agy-env"
    fake.write_text(
        "#!/usr/bin/python3\n"
        "import json, os\n"
        f"open({str(output)!r}, 'w').write(json.dumps(dict(os.environ)))\n"
        "print(json.dumps({'type':'result','status':'SUCCESS','response':'ok'}))\n",
        encoding="utf-8",
    )
    os.chmod(fake, 0o700)
    monkeypatch.setenv("OPENAI_API_KEY", "must-not-leak")
    monkeypatch.setenv("GITHUB_TOKEN", "must-not-leak")
    monkeypatch.setattr(
        "daftar_api.executors.get_settings",
        lambda: Settings(runtime_antigravity_binary=str(fake)),
    )
    asyncio.run(AntigravityProcess(tmp_path, "Inspect").run())
    environment = json.loads(output.read_text(encoding="utf-8"))
    assert "OPENAI_API_KEY" not in environment
    assert "GITHUB_TOKEN" not in environment


def test_antigravity_timeout_terminates_process_tree(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    child_file = tmp_path / "child.pid"
    fake = tmp_path / "agy-hang"
    fake.write_text(
        f"#!/bin/sh\nsleep 60 & echo $! > {str(child_file)!r}\nwait\n",
        encoding="utf-8",
    )
    os.chmod(fake, 0o700)
    monkeypatch.setattr(
        "daftar_api.executors.get_settings",
        lambda: SimpleNamespace(
            runtime_antigravity_binary=str(fake), runtime_session_duration_seconds=2
        ),
    )
    result = asyncio.run(AntigravityProcess(tmp_path, "Inspect").run())
    assert result.error_code == "PROVIDER_TIMEOUT"
    child_pid = int(child_file.read_text(encoding="utf-8"))
    for _ in range(100):
        try:
            os.kill(child_pid, 0)
        except ProcessLookupError:
            break
        time.sleep(0.01)
    else:
        raise AssertionError("child process survived Antigravity timeout")


def test_antigravity_events_are_redacted(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    fake = _fake_agy(
        tmp_path,
        [
            {
                "type": "step_update",
                "step_type": "tool",
                "tool_info": {"output": "Bearer provider-secret"},
            },
            {"type": "result", "status": "SUCCESS", "response": "ok"},
        ],
    )
    monkeypatch.setattr(
        "daftar_api.executors.get_settings",
        lambda: Settings(runtime_antigravity_binary=str(fake)),
    )
    process = AntigravityProcess(tmp_path, "Inspect")
    asyncio.run(process.run())
    assert "provider-secret" not in str(process.events)
