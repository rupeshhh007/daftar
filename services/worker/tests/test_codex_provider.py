"""App-server protocol fixtures. No provider request or repository code execution."""

from __future__ import annotations

import asyncio
import os
import sys
import uuid
from pathlib import Path
from typing import Any

import pytest
from daftar_api.config import Settings
from daftar_worker.codex_provider import CodexSourceProvider, response_failure
from daftar_worker.provider import ProviderError
from pydantic import BaseModel


class Result(BaseModel):
    answer: str


@pytest.fixture
def harness(tmp_path: Path) -> tuple[Settings, Path]:
    binary = tmp_path / "codex-fixture"
    binary.write_text(
        f"#!{sys.executable}\n"
        + """
import json, sys
for line in sys.stdin:
    request = json.loads(line)
    method = request.get("method")
    if method == "initialized": continue
    if method == "initialize": result = {}
    elif method == "thread/start":
        assert request["params"]["ephemeral"] is True
        assert request["params"]["approvalPolicy"] == "never"
        result = {"thread":{"id":"thread-fixture"},
                  "activePermissionProfile":{"id":"daftar-source"}}
    elif method == "turn/start":
        params = request["params"]
        assert "sandboxPolicy" not in params
        assert "answer" in params["outputSchema"]["properties"]
        result = {"turn":{"id":"turn-fixture"}}
    else: raise ValueError("Unexpected method")
    print(json.dumps({"id":request["id"], "result":result}), flush=True)
    if method == "turn/start":
        text = params["input"][0]["text"]
        if text.startswith("retry-"):
            count = 3 if text == "retry-exhausted" else 2 if text == "retry-twice" else 1
            if text == "retry-no-final":
                print(json.dumps({"method":"item/completed","params":{"threadId":"thread-fixture",
                    "item":{"type":"agentMessage","text":json.dumps({"answer":"discard"})}}}),flush=True)
            for index in range(count):
                print(json.dumps({"method":"error","params":{
                    "threadId":"other-thread" if text == "retry-other-thread" else "thread-fixture",
                    "turnId":"turn-fixture", "willRetry":text != "retry-terminal",
                    "error":{"codexErrorInfo":{"other":{}},
                             "message":"private source and credential"}
                }}),flush=True)
            if text == "retry-timeout":
                import time
                time.sleep(30)
            if text == "retry-no-final":
                print(json.dumps({"method":"turn/completed","params":{"threadId":"thread-fixture",
                    "turn":{"id":"turn-fixture","status":"completed"}}}),flush=True)
                continue
        if text == "tool":
            print(json.dumps({"id":90,"method":"item/commandExecution/requestApproval","params":{}}),flush=True)
            continue
        if text == "timeout":
            import time
            time.sleep(30)
        if text == "disconnect": sys.exit(0)
        print(json.dumps({"method":"item/completed","params":{"item":
            {"type":"reasoning","text":"private internal text"}}}),flush=True)
        print(json.dumps({"method":"item/completed","params":{"threadId":"thread-fixture","item":{"type":"agentMessage","text":json.dumps({"answer":"fixture"})}}}),flush=True)
        status = "failed" if text == "failed" else "completed"
        print(json.dumps({"method":"turn/completed","params":{"threadId":"thread-fixture","turn":{"id":"turn-fixture","status":status}}}),flush=True)
"""
    )
    binary.chmod(0o700)
    return Settings(
        _env_file=None,
        planning_provider="chatgpt",
        planning_account_id=uuid.uuid4(),
        planning_workspace_id=uuid.uuid4(),
        planning_model="explicit-model",
        runtime_codex_binary=str(binary),
    ), binary


def test_protocol_uses_selected_account_without_host_credentials_or_tools(
    harness: tuple[Settings, Path],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings, _ = harness
    actual = asyncio.create_subprocess_exec
    calls = []
    monkeypatch.setenv("OPENAI_API_KEY", "server-secret")
    monkeypatch.setenv("NODE_OPTIONS", "server-hook")

    async def launch(*args: str, **kwargs: Any) -> asyncio.subprocess.Process:
        calls.append(args)
        assert "private source" not in " ".join(args)
        assert kwargs["env"]["ACCESS_TOKEN"] == "fixture-token"
        assert "OPENAI_API_KEY" not in kwargs["env"] and "NODE_OPTIONS" not in kwargs["env"]
        assert kwargs["env"]["HOME"] != os.environ["HOME"]
        assert not list(kwargs["cwd"].iterdir())
        for disabled in ["shell_tool", "apps", "hooks", "view_image", "browser_use", "multi_agent"]:
            assert f"features.{disabled}=false" in args
        return await actual(*args, **kwargs)

    monkeypatch.setattr(asyncio, "create_subprocess_exec", launch)
    provider = CodexSourceProvider(settings, token_loader=lambda: "fixture-token")
    result = provider._generate("private source", Result)
    assert result.value.answer == "fixture"
    assert result.usage.total_tokens is None
    assert len(calls) == 1


@pytest.mark.parametrize(
    ("prompt", "code"),
    [
        ("tool", "CODEX_TOOL_BLOCKED"),
        ("disconnect", "CODEX_INCOMPLETE"),
        ("failed", "CODEX_INCOMPLETE"),
        ("timeout", "CODEX_TIMEOUT"),
        ("retry-exhausted", "CODEX_STREAM_INTERRUPTED"),
        ("retry-other-thread", "CODEX_RESPONSE_FAILED"),
        ("retry-terminal", "CODEX_RESPONSE_FAILED"),
        ("retry-no-final", "CODEX_INCOMPLETE"),
        ("retry-timeout", "CODEX_TIMEOUT"),
    ],
)
def test_tools_partial_results_and_timeout_fail_closed(
    harness: tuple[Settings, Path],
    prompt: str,
    code: str,
) -> None:
    settings, _ = harness
    provider = CodexSourceProvider(
        settings,
        token_loader=lambda: "fixture-token",
        timeout_seconds=0.5 if prompt in {"timeout", "retry-timeout"} else 5,
    )
    with pytest.raises(ProviderError) as raised:
        provider._generate(prompt, Result)
    assert raised.value.code == code
    assert "private" not in str(raised.value)


@pytest.mark.parametrize("prompt", ["retry-success", "retry-twice"])
def test_runtime_retry_notification_can_complete_without_a_duplicate_model_request(
    harness: tuple[Settings, Path],
    prompt: str,
) -> None:
    settings, _ = harness
    provider = CodexSourceProvider(settings, token_loader=lambda: "fixture-token")
    assert provider._generate(prompt, Result).value.answer == "fixture"
    assert provider._calls_used == 1


def test_cancellation_does_not_load_credentials(harness: tuple[Settings, Path]) -> None:
    settings, _ = harness

    def token() -> str:
        pytest.fail("Cancelled request must not load credentials")

    with pytest.raises(ProviderError) as raised:
        CodexSourceProvider(settings, token_loader=token, cancelled=lambda: True)._generate(
            "x", Result
        )
    assert raised.value.code == "BUILD_CANCELLED"


@pytest.mark.parametrize(
    ("info", "code"),
    [
        ("usageLimitExceeded", "CODEX_USAGE_UNAVAILABLE"),
        ("rateLimitExceeded", "CODEX_RATE_LIMITED"),
        ("unauthorized", "REAUTHENTICATION_REQUIRED"),
        ("contextWindowExceeded", "CODEX_CONTEXT_LIMIT"),
        ({"other": {}}, "CODEX_RESPONSE_FAILED"),
        ({"httpConnectionFailed": {"httpStatusCode": 403}}, "REAUTHENTICATION_REQUIRED"),
        ({"httpConnectionFailed": {"httpStatusCode": 429}}, "CODEX_RATE_LIMITED"),
        ({"httpConnectionFailed": {"httpStatusCode": 503}}, "CODEX_SERVICE_UNAVAILABLE"),
        ({"responseStreamDisconnected": {"httpStatusCode": None}}, "CODEX_STREAM_INTERRUPTED"),
    ],
)
def test_codex_failures_are_actionable_and_do_not_expose_raw_provider_errors(
    info: Any, code: str
) -> None:
    error = response_failure({"codexErrorInfo": info, "message": "private source and credential"})
    assert error.code == code
    assert "private" not in str(error)
