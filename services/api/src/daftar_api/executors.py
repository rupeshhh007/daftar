from __future__ import annotations

import asyncio
import contextlib
import hashlib
import json
import os
import re
import shutil
import signal
import time
from collections.abc import Awaitable, Callable
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Protocol

from daftar_api.codex_runtime import _redact
from daftar_api.config import get_settings
from daftar_api.errors import ApiError

PROBE_TTL_SECONDS = 30.0
MAX_PROVIDER_LINE_BYTES = 256_000
MAX_PROVIDER_OUTPUT_BYTES = 2_000_000


@dataclass(frozen=True)
class ExecutorCapabilities:
    provider_id: str
    display_name: str
    enabled: bool
    installed: bool
    authenticated: bool | None
    available: bool
    read_only_supported: bool
    workspace_write_supported: bool
    streaming_events_supported: bool
    human_approvals_supported: bool
    network_control_supported: bool | None
    cancellation_supported: bool
    known_version: str | None
    availability_reason: str | None
    usage_information: str

    def fingerprint(self) -> str:
        encoded = json.dumps(asdict(self), sort_keys=True, separators=(",", ":")).encode()
        return hashlib.sha256(encoded).hexdigest()

    def supports(self, mode: str) -> bool:
        return self.available and (
            self.read_only_supported if mode == "read_only" else self.workspace_write_supported
        )


class ExecutorAdapter(Protocol):
    provider_id: str

    async def capabilities(self, *, authenticated: bool | None = None) -> ExecutorCapabilities: ...


class _BoundedProbe:
    def __init__(self) -> None:
        self._cached: dict[object, tuple[float, ExecutorCapabilities]] = {}
        self._lock = asyncio.Lock()

    async def get(
        self, key: object, factory: Callable[[], Awaitable[ExecutorCapabilities]]
    ) -> ExecutorCapabilities:
        now = time.monotonic()
        cached = self._cached.get(key)
        if cached and now - cached[0] < PROBE_TTL_SECONDS:
            return cached[1]
        async with self._lock:
            now = time.monotonic()
            cached = self._cached.get(key)
            if cached and now - cached[0] < PROBE_TTL_SECONDS:
                return cached[1]
            value = await factory()
            self._cached[key] = (now, value)
            return value


async def _version(binary: str) -> str | None:
    resolved = shutil.which(binary)
    if resolved is None:
        return None
    try:
        process = await asyncio.create_subprocess_exec(
            resolved,
            "--version",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env={"PATH": os.environ.get("PATH", "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin")},
        )
        stdout, _stderr = await asyncio.wait_for(process.communicate(), timeout=5)
    except (OSError, TimeoutError):
        if "process" in locals() and process.returncode is None:
            process.kill()
            await process.wait()
        return None
    if process.returncode != 0:
        return None
    return stdout.decode(errors="replace").strip()[:120] or None


class CodexExecutor:
    provider_id = "codex"

    def __init__(self) -> None:
        self._probe = _BoundedProbe()

    async def capabilities(self, *, authenticated: bool | None = None) -> ExecutorCapabilities:
        async def probe() -> ExecutorCapabilities:
            settings = get_settings()
            installed = shutil.which(settings.runtime_codex_binary) is not None
            version = await _version(settings.runtime_codex_binary) if installed else None
            usable = installed and version is not None and authenticated is True
            reason = None
            if not installed:
                reason = "Official Codex CLI is not installed"
            elif version is None:
                reason = "Codex CLI capability probe failed"
            elif authenticated is not True:
                reason = "An authorized ChatGPT-plan connection is required"
            return ExecutorCapabilities(
                provider_id=self.provider_id,
                display_name="Codex",
                enabled=True,
                installed=installed,
                authenticated=authenticated,
                available=usable,
                read_only_supported=True,
                workspace_write_supported=True,
                streaming_events_supported=True,
                human_approvals_supported=True,
                network_control_supported=True,
                cancellation_supported=True,
                known_version=version,
                availability_reason=reason,
                usage_information="ChatGPT plan allowance is not programmatically available",
            )

        # Authorization is mutable, so cache only the expensive binary probe indirectly by
        # including it in a short-lived full result.
        return await self._probe.get(authenticated, probe)


class AntigravityExecutor:
    provider_id = "antigravity"

    def __init__(self) -> None:
        self._probe = _BoundedProbe()

    async def capabilities(self, *, authenticated: bool | None = None) -> ExecutorCapabilities:
        async def probe() -> ExecutorCapabilities:
            settings = get_settings()
            installed = shutil.which(settings.runtime_antigravity_binary) is not None
            version = await _version(settings.runtime_antigravity_binary) if installed else None
            enabled = settings.runtime_antigravity_enabled
            # The documented headless interface has no non-consuming authentication-status
            # command and cannot pause for an external Daftar approval decision. We therefore
            # never infer authentication from binary presence or cached credential files.
            usable = enabled and installed and version is not None and authenticated is True
            if not enabled:
                reason = "Antigravity execution is disabled by local configuration"
            elif not installed:
                reason = "Official Antigravity CLI (agy) is not installed"
            elif version is None:
                reason = "Antigravity CLI capability probe failed or is unsupported"
            elif authenticated is not True:
                reason = "Antigravity authentication cannot be verified without an explicit run"
            else:
                reason = None
            return ExecutorCapabilities(
                provider_id=self.provider_id,
                display_name="Google Antigravity",
                enabled=enabled,
                installed=installed,
                authenticated=authenticated,
                available=usable,
                # Headless mode automatically permits workspace file operations, so it cannot
                # truthfully enforce Daftar's read-only mode.
                read_only_supported=False,
                workspace_write_supported=True,
                streaming_events_supported=True,
                human_approvals_supported=False,
                network_control_supported=None,
                cancellation_supported=True,
                known_version=version,
                availability_reason=reason,
                usage_information="Allowance and billing status are not exposed by the CLI",
            )

        return await self._probe.get(authenticated, probe)


class ExecutorRegistry:
    def __init__(self, adapters: list[ExecutorAdapter] | None = None) -> None:
        adapters = adapters or [CodexExecutor(), AntigravityExecutor()]
        self._adapters = {adapter.provider_id: adapter for adapter in adapters}

    async def list(self, *, codex_authenticated: bool) -> list[ExecutorCapabilities]:
        results = await asyncio.gather(
            *(
                adapter.capabilities(
                    authenticated=codex_authenticated if provider_id == "codex" else None
                )
                for provider_id, adapter in self._adapters.items()
            )
        )
        return sorted(results, key=lambda item: item.provider_id)

    async def get(self, provider_id: str, *, codex_authenticated: bool) -> ExecutorCapabilities:
        adapter = self._adapters.get(provider_id)
        if adapter is None:
            raise ApiError(404, "EXECUTOR_NOT_FOUND", "Executor was not found")
        return await adapter.capabilities(
            authenticated=codex_authenticated if provider_id == "codex" else None
        )


@dataclass(frozen=True)
class AntigravityResult:
    status: str
    response: str
    error_code: str | None
    usage: dict[str, Any] | None
    soft_failure: bool


class AntigravityProcess:
    """Official `agy` headless process wrapper; it never uses a shell or permission bypass."""

    def __init__(self, workspace: Path, task: str, model: str | None = None) -> None:
        self.workspace = workspace
        self.task = task
        self.model = model
        self.process: asyncio.subprocess.Process | None = None
        self.process_group_id: int | None = None
        self.events: list[dict[str, Any]] = []
        self.stderr = ""

    def arguments(self) -> list[str]:
        settings = get_settings()
        resolved_binary = shutil.which(settings.runtime_antigravity_binary)
        if resolved_binary is None:
            raise ApiError(503, "ANTIGRAVITY_BINARY_UNAVAILABLE", "Antigravity is unavailable")
        args = [
            str(Path(resolved_binary).resolve(strict=True)),
            "-p",
            self.task,
            "--output-format",
            "stream-json",
            "--sandbox",
            "--print-timeout",
            str(settings.runtime_session_duration_seconds),
        ]
        if self.model:
            args.extend(["--model", self.model])
        return args

    async def run(self) -> AntigravityResult:
        env = {
            "PATH": "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin",
            "HOME": str(Path.home()),
        }
        try:
            self.process = await asyncio.create_subprocess_exec(
                *self.arguments(),
                cwd=self.workspace,
                env=env,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                start_new_session=True,
            )
            self.process_group_id = self.process.pid
        except OSError as exc:
            raise ApiError(
                503, "ANTIGRAVITY_BINARY_UNAVAILABLE", "Antigravity is unavailable"
            ) from exc
        assert self.process.stdout and self.process.stderr
        stderr_task = asyncio.create_task(self._read_stderr())
        terminal: dict[str, Any] | None = None
        total = 0
        try:
            try:
                async with asyncio.timeout(get_settings().runtime_session_duration_seconds):
                    while line := await self.process.stdout.readline():
                        total += len(line)
                        if len(line) > MAX_PROVIDER_LINE_BYTES or total > MAX_PROVIDER_OUTPUT_BYTES:
                            raise ApiError(
                                413,
                                "PROVIDER_OUTPUT_TOO_LARGE",
                                "Provider output exceeded limits",
                            )
                        try:
                            event = json.loads(line)
                        except json.JSONDecodeError as exc:
                            raise ApiError(
                                502,
                                "ANTIGRAVITY_PROTOCOL_ERROR",
                                "Malformed provider event",
                            ) from exc
                        if not isinstance(event, dict) or not isinstance(event.get("type"), str):
                            raise ApiError(
                                502, "ANTIGRAVITY_PROTOCOL_ERROR", "Unexpected provider event"
                            )
                        safe_event = _redact(event)
                        self.events.append(safe_event)
                        if event["type"] == "result":
                            terminal = event
                    returncode = await self.process.wait()
                    await stderr_task
            except TimeoutError:
                await self.cancel()
                return AntigravityResult("FAILED", "", "PROVIDER_TIMEOUT", None, True)
        except asyncio.CancelledError:
            await self.cancel()
            raise
        except Exception:
            await self.cancel()
            raise
        finally:
            if not stderr_task.done():
                stderr_task.cancel()
        if terminal is None:
            return AntigravityResult("INDETERMINATE", "", "MISSING_TERMINAL_RESULT", None, True)
        status = str(terminal.get("status", "INVALID")).upper()
        soft_failure = any(_event_failed(event) for event in self.events)
        if returncode != 0:
            return AntigravityResult("FAILED", "", _classify_error(self.stderr), None, True)
        if status != "SUCCESS" or soft_failure:
            return AntigravityResult(
                "FAILED" if status != "CANCELED" else "CANCELLED",
                str(terminal.get("response") or ""),
                _classify_error(str(terminal.get("error") or self.stderr)),
                terminal.get("usage") if isinstance(terminal.get("usage"), dict) else None,
                True,
            )
        return AntigravityResult(
            "COMPLETED",
            str(terminal.get("response") or ""),
            None,
            terminal.get("usage") if isinstance(terminal.get("usage"), dict) else None,
            False,
        )

    async def cancel(self) -> None:
        if self.process_group_id is not None:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(self.process_group_id, signal.SIGTERM)
        if self.process and self.process.returncode is None:
            try:
                await asyncio.wait_for(self.process.wait(), timeout=5)
            except TimeoutError:
                if self.process_group_id is not None:
                    with contextlib.suppress(ProcessLookupError):
                        os.killpg(self.process_group_id, signal.SIGKILL)
                await self.process.wait()

    async def _read_stderr(self) -> None:
        assert self.process and self.process.stderr
        data = await self.process.stderr.read(MAX_PROVIDER_OUTPUT_BYTES + 1)
        if len(data) > MAX_PROVIDER_OUTPUT_BYTES:
            data = data[:MAX_PROVIDER_OUTPUT_BYTES]
        self.stderr = str(_redact(data.decode(errors="replace")))


def _event_failed(event: dict[str, Any]) -> bool:
    if event.get("type") != "step_update":
        return False
    tool = event.get("tool_info")
    return isinstance(tool, dict) and (
        bool(tool.get("error"))
        or str(tool.get("state", "")).upper() in {"DENIED", "FAILED", "ERROR"}
    )


def _classify_error(value: str) -> str:
    lowered = value.lower()
    if re.search(r"quota|rate.?limit|usage.?limit|exhaust", lowered):
        return "PROVIDER_USAGE_EXHAUSTED"
    if re.search(r"auth|sign.?in|login|credential", lowered):
        return "PROVIDER_AUTHENTICATION_REQUIRED"
    if re.search(r"permission|denied|not allowed", lowered):
        return "PROVIDER_PERMISSION_DENIED"
    return "PROVIDER_EXECUTION_FAILED"


executor_registry = ExecutorRegistry()
