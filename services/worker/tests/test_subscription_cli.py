"""Provider fixtures and local transport checks; no live inference or account credentials."""

from __future__ import annotations

import json
import os
import sys
import uuid
from pathlib import Path
from typing import Any

import pytest
from daftar_api.config import Settings
from daftar_worker.provider import ProviderError
from daftar_worker.provider_factory import planning_provider, subscription_provider
from daftar_worker.subscription_cli import SubscriptionCLIProvider, run_cli
from pydantic import BaseModel


class Result(BaseModel):
    answer: str


@pytest.fixture
def configured(tmp_path: Path) -> Settings:
    return Settings(
        _env_file=None,
        runtime_data_dir=tmp_path,
        planning_provider="claude_subscription",
        planning_account_id=uuid.uuid4(),
        planning_workspace_id=uuid.uuid4(),
        planning_model="explicit-test-model",
    )


def profile(settings: Settings, provider: str) -> Path:
    path = (
        settings.runtime_data_dir
        / "subscription-profiles"
        / provider
        / str(settings.planning_account_id)
    )
    path.mkdir(parents=True, mode=0o700)
    path.chmod(0o700)
    return path


@pytest.mark.parametrize("auth", ["api_key", "third_party", "oauth_token", "none"])
def test_claude_refuses_non_subscription_auth_without_inference(
    configured: Settings, auth: str
) -> None:
    profile(configured, "claude_subscription")
    calls = []

    def runner(args: list[str], **kwargs: Any) -> str:
        calls.append(args)
        assert kwargs["payload"] == ""
        return json.dumps({"authMethod": auth})

    provider = SubscriptionCLIProvider(
        configured,
        provider="claude_subscription",
        account_id=configured.planning_account_id,  # type: ignore[arg-type]
        model="explicit-test-model",
        runner=runner,
    )
    with pytest.raises(ProviderError) as raised:
        provider._generate("private source", Result)
    assert raised.value.code == "SUBSCRIPTION_SIGN_IN_REQUIRED"
    assert calls == [["claude", "auth", "status"]]


def test_claude_requires_completed_structured_result(configured: Settings) -> None:
    profile(configured, "claude_subscription")

    def runner(args: list[str], **kwargs: Any) -> str:
        if args[1:] == ["auth", "status"]:
            return '{"authMethod":"claude.ai"}'
        assert args[args.index("--tools") + 1] == ""
        assert args[args.index("--disallowedTools") + 1] == "*"
        assert "--restricted" in args and "--no-session-persistence" in args
        assert "private source" not in " ".join(args)
        return '{"subtype":"success","structured_output":{"answer":"fixture"}}'

    provider = SubscriptionCLIProvider(
        configured,
        provider="claude_subscription",
        account_id=configured.planning_account_id,  # type: ignore[arg-type]
        model="explicit-test-model",
        runner=runner,
    )
    assert provider._generate("private source", Result).value.answer == "fixture"


@pytest.mark.parametrize(
    "output", ["not json", "{}", '{"response":"unfinished"}', '{"error":{"message":"private"}}']
)
def test_invalid_provider_output_is_sanitized(configured: Settings, output: str) -> None:
    profile(configured, "claude_subscription")
    provider = SubscriptionCLIProvider(
        configured,
        provider="claude_subscription",
        account_id=configured.planning_account_id,  # type: ignore[arg-type]
        model="explicit-test-model",
        runner=lambda args, **kwargs: (
            '{"authMethod":"claude.ai"}' if args[1:] == ["auth", "status"] else output
        ),
    )
    with pytest.raises(ProviderError) as raised:
        provider._generate("private source", Result)
    assert raised.value.code == "SUBSCRIPTION_INVALID_OUTPUT"
    assert "private" not in str(raised.value)


def test_missing_public_and_symlink_profiles_fail_closed(
    configured: Settings, tmp_path: Path
) -> None:
    with pytest.raises(ProviderError):
        planning_provider(configured)
    path = profile(configured, "claude_subscription")
    path.chmod(0o755)
    with pytest.raises(ProviderError):
        subscription_provider(configured)
    path.rmdir()
    destination = tmp_path / "other-profile"
    destination.mkdir(mode=0o700)
    path.symlink_to(destination)
    with pytest.raises(ProviderError):
        planning_provider(configured)


def test_transport_bounds_output_cancellation_and_time(tmp_path: Path) -> None:
    env = {"PATH": os.environ.get("PATH", "")}
    args = [sys.executable, "-c", "import sys; print(sys.stdin.read())"]
    assert (
        run_cli(
            args, cwd=tmp_path, env=env, payload="fixture", timeout=3, cancelled=lambda: False
        ).strip()
        == "fixture"
    )
    with pytest.raises(ProviderError) as raised:
        run_cli(
            args,
            cwd=tmp_path,
            env=env,
            payload="x" * 500,
            timeout=3,
            cancelled=lambda: False,
            max_output=50,
        )
    assert raised.value.code == "SUBSCRIPTION_OUTPUT_LIMIT"
    with pytest.raises(ProviderError) as raised:
        run_cli(args, cwd=tmp_path, env=env, payload="fixture", timeout=3, cancelled=lambda: True)
    assert raised.value.code == "BUILD_CANCELLED"
    with pytest.raises(ProviderError) as raised:
        run_cli(
            [sys.executable, "-c", "import time; time.sleep(10)"],
            cwd=tmp_path,
            env=env,
            payload="",
            timeout=0.1,
            cancelled=lambda: False,
        )
    assert raised.value.code == "SUBSCRIPTION_TIMEOUT"


def test_scoped_subscription_configuration_is_required() -> None:
    with pytest.raises(ValueError):
        Settings(_env_file=None, planning_provider="claude_subscription")
