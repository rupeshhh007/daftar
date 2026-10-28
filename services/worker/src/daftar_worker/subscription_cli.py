"""Tool-free structured inference through official, account-isolated subscription CLIs.

Source is supplied over stdin, never command arguments. These adapters cannot edit a
repository or execute model-selected commands. They are separate from coding executors.
"""

from __future__ import annotations

import contextlib
import fcntl
import json
import os
import re
import selectors
import signal
import subprocess
import tempfile
import time
import uuid
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any, Literal

from daftar_api.config import Settings
from daftar_api.planning import ProviderUsage
from pydantic import BaseModel, ValidationError

from daftar_worker.provider import GeneratedArtifact, ProviderError, StructuredPlanningPrompts

SubscriptionProvider = Literal["claude_subscription"]
MAX_INPUT = 4_000_000
MAX_OUTPUT = 16_777_216


def _failure(code: str, message: str) -> ProviderError:
    return ProviderError(code, message, transient=False)


@contextlib.contextmanager
def profile_lock(profile: Path, cancelled: Callable[[], bool], timeout: float) -> Iterator[None]:
    """Serialize official CLI refreshes without copying or inspecting OAuth credentials."""
    try:
        descriptor = os.open(
            profile / ".daftar.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600
        )
    except OSError:
        raise _failure(
            "SUBSCRIPTION_PROFILE_INVALID", "Subscription profile is unavailable"
        ) from None
    started = time.monotonic()
    try:
        while True:
            if cancelled():
                raise _failure("BUILD_CANCELLED", "Generation was cancelled")
            try:
                fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() - started > timeout:
                    raise _failure(
                        "SUBSCRIPTION_BUSY", "This subscription is serving another agent"
                    ) from None
                time.sleep(0.05)
        yield
    finally:
        fcntl.flock(descriptor, fcntl.LOCK_UN)
        os.close(descriptor)


def profile_directory(
    settings: Settings, provider: SubscriptionProvider, account: uuid.UUID
) -> Path:
    root = settings.runtime_data_dir / "subscription-profiles"
    path = root / provider / str(account)
    # Never follow an account profile outside the managed root.
    if path.resolve() != root.resolve() / provider / str(account):
        raise _failure("SUBSCRIPTION_PROFILE_INVALID", "Subscription profile path is unsafe")
    if not path.is_dir() or path.stat().st_mode & 0o077:
        raise _failure("SUBSCRIPTION_SIGN_IN_REQUIRED", "Connect this subscription account first")
    return path


def run_cli(
    args: list[str],
    *,
    cwd: Path,
    env: dict[str, str],
    payload: str,
    timeout: float,
    cancelled: Callable[[], bool],
    max_output: int = MAX_OUTPUT,
) -> str:
    """Drain bounded output, enforce total time/cancellation, and reap the process group."""
    if len(payload.encode()) > MAX_INPUT:
        raise _failure("SUBSCRIPTION_INPUT_LIMIT", "Provider input exceeded its size limit")
    if cancelled():
        raise _failure("BUILD_CANCELLED", "Generation was cancelled")
    try:
        process = subprocess.Popen(
            args,
            cwd=cwd,
            env=env,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
    except OSError:
        raise _failure(
            "SUBSCRIPTION_CLI_UNAVAILABLE", "The official provider CLI is unavailable"
        ) from None
    assert process.stdin is not None and process.stdout is not None
    selector = selectors.DefaultSelector()
    output = bytearray()
    remaining = memoryview(payload.encode())
    started = time.monotonic()
    try:
        os.set_blocking(process.stdin.fileno(), False)
        os.set_blocking(process.stdout.fileno(), False)
        selector.register(process.stdin, selectors.EVENT_WRITE)
        selector.register(process.stdout, selectors.EVENT_READ)
        while selector.get_map():
            if cancelled():
                raise _failure("BUILD_CANCELLED", "Generation was cancelled")
            if time.monotonic() - started > timeout:
                raise _failure("SUBSCRIPTION_TIMEOUT", "The provider exceeded its time limit")
            for key, _ in selector.select(timeout=0.1):
                if key.fileobj is process.stdin:
                    try:
                        sent = os.write(process.stdin.fileno(), remaining[:65536])
                        remaining = remaining[sent:]
                    except BlockingIOError:
                        continue
                    except BrokenPipeError:
                        remaining = memoryview(b"")
                    if not remaining:
                        selector.unregister(process.stdin)
                        process.stdin.close()
                else:
                    try:
                        chunk = os.read(process.stdout.fileno(), 65536)
                    except BlockingIOError:
                        continue
                    if not chunk:
                        selector.unregister(process.stdout)
                        continue
                    output.extend(chunk)
                    if len(output) > max_output:
                        raise _failure(
                            "SUBSCRIPTION_OUTPUT_LIMIT", "Provider output exceeded its size limit"
                        )
        while process.poll() is None:
            if cancelled() or time.monotonic() - started > timeout:
                raise _failure("SUBSCRIPTION_INTERRUPTED", "Provider execution was interrupted")
            time.sleep(0.05)
        if process.returncode != 0:
            raise _failure(
                "SUBSCRIPTION_REQUEST_FAILED", "The provider failed; check sign-in and allowance"
            )
        try:
            return output.decode("utf-8")
        except UnicodeDecodeError:
            raise _failure(
                "SUBSCRIPTION_INVALID_OUTPUT", "Provider returned invalid text"
            ) from None
    finally:
        selector.close()
        with contextlib.suppress(ProcessLookupError):
            os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=2)
        except subprocess.TimeoutExpired:
            pass
        finally:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(process.pid, signal.SIGKILL)
            process.wait()
        if not process.stdin.closed:
            process.stdin.close()
        process.stdout.close()


class SubscriptionCLIProvider(StructuredPlanningPrompts):
    name: str

    def __init__(
        self,
        settings: Settings,
        *,
        provider: SubscriptionProvider,
        account_id: uuid.UUID,
        model: str,
        cancelled: Callable[[], bool] | None = None,
        runner: Callable[..., str] = run_cli,
    ) -> None:
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}", model):
            raise ValueError("Choose an explicit provider model identifier")
        self.settings, self.name = settings, provider
        self.profile = profile_directory(settings, provider, account_id)
        self.model = model
        self.cancelled = cancelled or (lambda: False)
        self.runner = runner
        self.calls = 0

    def start_run(self) -> None:
        self.calls = 0

    def _generate[ArtifactT: BaseModel](
        self,
        prompt: str,
        schema: type[ArtifactT],
    ) -> GeneratedArtifact[ArtifactT]:
        if self.calls >= self.settings.max_planning_calls_per_run:
            raise _failure("PLANNING_CALL_LIMIT_REACHED", "Generation reached its request limit")
        self.calls += 1
        with profile_lock(self.profile, self.cancelled, self.settings.llm_timeout_seconds):
            return self._execute(prompt, schema)

    def _execute[ArtifactT: BaseModel](
        self,
        prompt: str,
        schema: type[ArtifactT],
    ) -> GeneratedArtifact[ArtifactT]:
        # Only non-secret process essentials; never inherit API keys, proxy overrides,
        # provider tokens, debug hooks, NODE_OPTIONS, or the server's credentials.
        env = {
            key: os.environ[key] for key in ("PATH", "HOME", "TMPDIR", "USER") if key in os.environ
        }
        env.update({"NO_COLOR": "1", "TERM": "dumb", "CI": "true"})
        with tempfile.TemporaryDirectory(prefix="daftar-inference-") as temporary:
            cwd = Path(temporary)
            env["CLAUDE_CONFIG_DIR"] = str(self.profile)
            # Subscription authentication is checked without inference. API-key,
            # proxy, setup-token and third-party auth modes cannot launch here.
            raw_status = self.runner(
                ["claude", "auth", "status"],
                cwd=cwd,
                env=env,
                payload="",
                timeout=10,
                cancelled=self.cancelled,
                max_output=16384,
            )
            try:
                status = json.loads(raw_status)
                if status.get("authMethod") != "claude.ai":
                    raise ValueError
            except (ValueError, AttributeError):
                raise _failure(
                    "SUBSCRIPTION_SIGN_IN_REQUIRED", "Sign in with a Claude subscription"
                ) from None
            args = [
                "claude",
                "--print",
                "--output-format",
                "json",
                "--model",
                self.model,
                "--restricted",
                "--safe-mode",
                "--tools",
                "",
                "--disallowedTools",
                "*",
                "--strict-mcp-config",
                "--mcp-config",
                '{"mcpServers":{}}',
                "--setting-sources",
                "",
                "--no-session-persistence",
                "--json-schema",
                json.dumps(schema.model_json_schema()),
            ]
            payload = (
                "Return one JSON object matching this schema. No tools or private reasoning.\n"
                + json.dumps(schema.model_json_schema())
                + "\nREQUEST:\n"
                + prompt
            )
            raw = self.runner(
                args,
                cwd=cwd,
                env=env,
                payload=payload,
                timeout=self.settings.llm_timeout_seconds,
                cancelled=self.cancelled,
            )
        try:
            envelope: Any = json.loads(raw)
            if not isinstance(envelope, dict) or envelope.get("error") or envelope.get("is_error"):
                raise ValueError
            if envelope.get("subtype") != "success":
                raise ValueError
            value = schema.model_validate(envelope["structured_output"])
        except (KeyError, ValueError, TypeError, ValidationError):
            raise _failure(
                "SUBSCRIPTION_INVALID_OUTPUT",
                "The provider did not return the required structured result",
            ) from None
        return GeneratedArtifact(value=value, usage=ProviderUsage())
