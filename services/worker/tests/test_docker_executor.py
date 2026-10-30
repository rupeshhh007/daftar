"""Isolation policy tests with fake Docker transport; no project code runs."""

from __future__ import annotations

import io
import json
import stat
import subprocess
import sys
import tarfile
import time
import uuid
from pathlib import Path
from typing import Any

import pytest
from daftar_api.errors import ApiError
from daftar_worker import docker_executor as module
from daftar_worker.browser_verification import BROWSER_INSTALL


def test_only_manifests_enter_a_networked_sandbox_and_project_commands_are_offline(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    operations: list[tuple[list[str], bytes | None]] = []

    def docker(args: list[str], *, data: bytes | None = None, timeout: float = 30) -> bytes:
        operations.append((args, data))
        return (
            b"{}"
            if args[0] == "inspect"
            else b"Docker Desktop"
            if args[0] == "info"
            else b"fixture"
        )

    monkeypatch.setattr(module, "_docker", docker)
    executor = module.DockerExecutor()
    sid = executor.create(uuid.uuid4())
    runs = [args for args, _ in operations if args[0] == "run"]
    assert len(runs) == 2
    for args in runs:
        assert "--read-only" in args and "--cap-drop" in args
        assert "--privileged" not in args and "--volume" not in args and "-v" not in args
    assert any("--internal" in args for args, _ in operations)
    work = next(args for args in runs if "--cpus" in args)
    assert work[work.index("--cpus") + 1] == "4"
    assert "setTimeout(()=>process.exit(0),600000)" in work
    with pytest.raises(ApiError) as blocked:
        executor.upload(sid, {"src/private.ts": b"private source"})
    assert blocked.value.code == "EXECUTION_NETWORK_ACTIVE"
    with pytest.raises(ApiError) as blocked:
        executor.launch(sid, ["npm", "run", "build"])
    assert blocked.value.code == "EXECUTION_NETWORK_ACTIVE"
    with pytest.raises(ApiError):
        executor.launch(sid, ["npm", "ci", "--ignore-scripts", "--ignore-scripts=false"])
    executor.upload(sid, {"package.json": b"{}"})
    tar_stream = next(data for args, data in operations if args[:2] == ["exec", "-i"])
    assert tar_stream is not None
    with tarfile.open(fileobj=io.BytesIO(tar_stream)) as archive:
        assert archive.getnames() == ["package.json"]
        assert archive.getmember("package.json").uid == 1000
    executor.network(sid, dependencies=False)
    executor.upload(sid, {"src/private.ts": b"private source"})
    with pytest.raises(ApiError):
        executor.network(sid, dependencies=True)
    executor.stop(sid)


def test_failed_network_disconnect_never_uploads_source(monkeypatch: pytest.MonkeyPatch) -> None:
    def docker(args: list[str], **_: Any) -> bytes:
        return (
            json.dumps({"still-connected": {}}).encode()
            if args[0] == "inspect"
            else b"Docker Desktop"
            if args[0] == "info"
            else b""
        )

    monkeypatch.setattr(module, "_docker", docker)
    executor = module.DockerExecutor()
    sid = executor.create(uuid.uuid4())
    with pytest.raises(ApiError) as failure:
        executor.network(sid, dependencies=False)
    assert failure.value.code == "EXECUTION_ISOLATION_UNVERIFIED"
    with pytest.raises(ApiError):
        executor.upload(sid, {"src/private.ts": b"private"})
    executor.stop(sid)


def test_only_known_session_and_browser_artifact_paths_are_accepted() -> None:
    executor = module.DockerExecutor()
    with pytest.raises(ApiError):
        executor.stop("../../other-container")
    with pytest.raises(ApiError):
        executor.read_file("local_" + uuid.uuid4().hex, "../../etc/passwd")
    assert "--ignore-scripts" in BROWSER_INSTALL


def test_docker_environment_ignores_remote_and_inherited_credentials(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Any
) -> None:
    monkeypatch.setattr(sys, "platform", "darwin")
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    monkeypatch.setattr(stat, "S_ISSOCK", lambda _: True)
    monkeypatch.setenv("DOCKER_HOST", "tcp://remote.example:2375")
    monkeypatch.setenv("VERCEL_TOKEN", "fixture-secret")
    socket_path = tmp_path / ".docker" / "run" / "docker.sock"
    socket_path.parent.mkdir(parents=True)
    socket_path.touch()
    environment = module._docker_env()
    assert environment["DOCKER_HOST"] == "unix://" + str(socket_path)
    assert "VERCEL_TOKEN" not in environment
    assert environment["DOCKER_CONFIG"] != str(tmp_path / ".docker")


def test_command_logs_are_released_after_collection_and_bound_to_session() -> None:
    from typing import cast
    from unittest.mock import Mock

    executor = module.DockerExecutor()
    sid = "local_" + uuid.uuid4().hex
    other = "local_" + uuid.uuid4().hex
    record = module.Command(sid, cast(Any, Mock()), bytearray(b"fixture output"))
    executor.commands["cmd_fixture"] = record
    with pytest.raises(ApiError):
        executor.logs(other, "cmd_fixture")
    assert executor.logs(sid, "cmd_fixture") == "fixture output"
    assert "cmd_fixture" not in executor.commands


def test_command_timeout_keeps_bounded_redacted_output_after_cleanup(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from unittest.mock import Mock

    executor = module.DockerExecutor()
    sid = "local_" + uuid.uuid4().hex
    process = Mock()
    process.poll.return_value = None
    record = module.Command(sid, process, bytearray(b"Registry timed out. bearer fixture-private"))
    executor.commands["cmd_fixture"] = record
    stopped: list[str] = []
    monkeypatch.setattr(executor, "stop", lambda session: stopped.append(session))
    times = iter([0, 301])
    monkeypatch.setattr(time, "monotonic", lambda: next(times))
    with pytest.raises(module.DockerCommandTimeout) as raised:
        executor.wait(sid, "cmd_fixture", lambda: False)
    assert stopped == [sid]
    assert raised.value.command_log == "Registry timed out. bearer [REDACTED]"
    assert raised.value.code == "EXECUTION_COMMAND_TIMEOUT"


def test_longer_install_still_stops_at_the_original_sandbox_deadline(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from unittest.mock import Mock

    executor = module.DockerExecutor()
    sid = "local_" + uuid.uuid4().hex
    process = Mock()
    process.poll.return_value = None
    executor.commands["cmd_fixture"] = module.Command(sid, process, timeout_seconds=450)
    executor.deadlines[sid] = 200
    times = iter([0, 201])
    monkeypatch.setattr(time, "monotonic", lambda: next(times))
    stopped: list[str] = []
    monkeypatch.setattr(executor, "stop", lambda session: stopped.append(session))
    with pytest.raises(module.DockerCommandTimeout):
        executor.wait(sid, "cmd_fixture", lambda: False)
    assert stopped == [sid]


def test_only_dependency_install_receives_the_larger_stage_budget(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from unittest.mock import Mock

    def process(*args: Any, **kwargs: Any) -> Any:
        fixture = Mock()
        fixture.stdout = io.BytesIO(b"Explicit process fixture")
        return fixture

    monkeypatch.setattr(subprocess, "Popen", process)
    monkeypatch.setattr(module, "_docker_env", lambda: {})
    executor = module.DockerExecutor()
    sid = "local_" + uuid.uuid4().hex
    executor.online[sid] = True
    install = executor.launch(sid, ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"])
    assert executor.commands[install].timeout_seconds == 450
    executor.online[sid] = False
    build = executor.launch(sid, ["npm", "run", "build"])
    assert executor.commands[build].timeout_seconds == 300


def test_missing_image_is_prepared_by_fixed_digest_before_sandbox_creation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    operations: list[list[str]] = []

    def docker(args: list[str], **_: Any) -> bytes:
        operations.append(args)
        if args[:2] == ["image", "inspect"]:
            raise ApiError(502, "EXECUTION_LOCAL_FAILED", "Fixture: image missing")
        return b"Docker Desktop" if args[0] == "info" else b"fixture"

    monkeypatch.setattr(module, "_docker", docker)
    executor = module.DockerExecutor()
    sid = executor.create(uuid.uuid4())
    pull = ["pull", "--platform", "linux/amd64", module.IMAGE]
    assert operations.index(pull) < next(i for i, args in enumerate(operations) if args[0] == "run")
    assert "@sha256:" in module.IMAGE
    executor.stop(sid)
