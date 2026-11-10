"""Local-only, bounded Docker verification with registry-only dependency egress.

The sandbox receives manifests while attached to a private registry proxy. It is disconnected
and checked for zero networks before any patched source or repository script is uploaded/run.
It receives no host mounts, Docker socket, user credentials, or inherited environment.
"""

from __future__ import annotations

import io
import json
import logging
import os
import re
import stat
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

from daftar_api.errors import ApiError
from daftar_api.team_build_schemas import safe_build_path

from daftar_worker.browser_verification import BROWSER_INSTALL
from daftar_worker.execution_provider import MAX_LOG, MAX_SOURCE

logger = logging.getLogger(__name__)

IMAGE = (
    "node:24-bookworm-slim@sha256:be8204d4bd327363357f532187b752ff62759c31bedf98e9e18fc08c9cbd605c"
)
PROXY = r"""const net=require("net"),http=require("http");
const allowed=new Set(["registry.npmjs.org","registry.yarnpkg.com"]);
const p=http.createServer((req,res)=>{res.writeHead(403);res.end("denied")});
p.on("connect",(req,client,head)=>{const m=/^([^:]+):([0-9]+)$/.exec(req.url||"");
if(!m||!allowed.has(m[1])||m[2]!=="443"){client.end("HTTP/1.1 403 Forbidden\r\n\r\n");return}
const upstream=net.connect(443,m[1],()=>{
client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
if(head.length)upstream.write(head);client.pipe(upstream);upstream.pipe(client)});
upstream.on("error",()=>client.destroy());client.on("error",()=>upstream.destroy())});
p.listen(3128,"0.0.0.0");setTimeout(()=>process.exit(0),600000);"""


def _failure(code: str, message: str) -> ApiError:
    return ApiError(502, code, message)


def _session(value: str) -> str:
    if not re.fullmatch(r"local_[0-9a-f]{32}", value):
        raise _failure("EXECUTION_SESSION_INVALID", "The local sandbox identity is invalid")
    return "daftar-verify-" + value[6:]


_DOCKER_CONFIG = tempfile.TemporaryDirectory(prefix="daftar-docker-config-")


def _docker_env() -> dict[str, str]:
    if sys.platform != "darwin":
        raise _failure(
            "EXECUTION_LOCAL_UNAVAILABLE", "Local verification requires Docker Desktop on macOS"
        )
    socket = Path.home() / ".docker" / "run" / "docker.sock"
    try:
        if not stat.S_ISSOCK(socket.stat().st_mode):
            raise ValueError
    except (OSError, ValueError):
        raise _failure("EXECUTION_LOCAL_UNAVAILABLE", "Start Docker Desktop on this Mac") from None
    return {
        "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
        "HOME": str(Path.home()),
        "DOCKER_HOST": "unix://" + str(socket),
        "DOCKER_CONFIG": _DOCKER_CONFIG.name,
    }


def _docker(args: list[str], *, data: bytes | None = None, timeout: float = 30) -> bytes:
    try:
        result = subprocess.run(
            ["docker", *args],
            input=data,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=timeout,
            check=False,
            env=_docker_env(),
        )
    except (OSError, subprocess.TimeoutExpired):
        raise _failure("EXECUTION_LOCAL_UNAVAILABLE", "Docker Desktop is unavailable") from None
    if result.returncode:
        raise _failure(
            "EXECUTION_LOCAL_FAILED", "The local sandbox could not complete an operation"
        )
    return result.stdout


@dataclass
class Command:
    session_id: str
    process: subprocess.Popen[bytes]
    output: bytearray = field(default_factory=bytearray)
    reader: threading.Thread | None = None
    timeout_seconds: int = 300

    def drain(self) -> None:
        assert self.process.stdout is not None
        while chunk := self.process.stdout.read(8192):
            self.output.extend(chunk)
            if len(self.output) > MAX_LOG:
                del self.output[:-MAX_LOG]


def redact_output(output: bytes) -> str:
    text = output[-MAX_LOG:].decode("utf-8", errors="replace")
    text = re.sub(
        r"\b(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b",
        "[REDACTED]",
        text,
    )
    return re.sub(r"(?i)(bearer\s+)[A-Za-z0-9._~-]+", r"\1[REDACTED]", text)


class DockerCommandTimeout(ApiError):
    def __init__(self, output: bytes) -> None:
        super().__init__(
            504, "EXECUTION_COMMAND_TIMEOUT", "Execution command exceeded its deadline"
        )
        self.command_log = redact_output(output)


class DockerExecutor:
    """One disposable Docker Desktop VM container per verification, local to this host."""

    def __init__(self) -> None:
        self.online: dict[str, bool] = {}
        self.commands: dict[str, Command] = {}
        self.deadlines: dict[str, float] = {}

    def create(self, verification_id: uuid.UUID) -> str:
        identity = "local_" + verification_id.hex
        name = _session(identity)
        network, proxy = name + "-net", name + "-proxy"
        common = ["--rm", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--read-only"]
        try:
            if (
                _docker(["info", "--format", "{{.OperatingSystem}}"], timeout=15).strip()
                != b"Docker Desktop"
            ):
                raise _failure(
                    "EXECUTION_LOCAL_UNAVAILABLE", "Local verification requires Docker Desktop"
                )
            try:
                _docker(["image", "inspect", IMAGE], timeout=15)
            except ApiError as error:
                if error.code != "EXECUTION_LOCAL_FAILED":
                    raise
                try:
                    # Fixed official digest only; no repository input or host credentials.
                    _docker(["pull", "--platform", "linux/amd64", IMAGE], timeout=180)
                except ApiError:
                    raise _failure(
                        "EXECUTION_IMAGE_UNAVAILABLE",
                        "Could not prepare the verification image; "
                        "check Docker's registry connection",
                    ) from None
            started = time.monotonic()
            _docker(["network", "create", "--internal", network])
            _docker(
                [
                    "run",
                    "-d",
                    *common,
                    "--pull",
                    "never",
                    "--platform",
                    "linux/amd64",
                    "--name",
                    proxy,
                    "--memory",
                    "128m",
                    "--pids-limit",
                    "64",
                    "--entrypoint",
                    "node",
                    IMAGE,
                    "-e",
                    PROXY,
                ],
                timeout=60,
            )
            _docker(["network", "connect", "--alias", "daftar-registry", network, proxy])
            _docker(
                [
                    "run",
                    "-d",
                    *common,
                    "--pull",
                    "never",
                    "--platform",
                    "linux/amd64",
                    "--name",
                    name,
                    "--network",
                    network,
                    "--memory",
                    "3g",
                    "--cpus",
                    "4",
                    "--pids-limit",
                    "512",
                    "--shm-size",
                    "256m",
                    "--user",
                    "1000:1000",
                    "--workdir",
                    "/vercel",
                    "--tmpfs",
                    "/vercel:rw,exec,nosuid,nodev,uid=1000,gid=1000,size=2g",
                    "--tmpfs",
                    "/tmp:rw,exec,nosuid,nodev,uid=1000,gid=1000,size=1536m",
                    "--env",
                    "HOME=/tmp",
                    "--env",
                    "CI=true",
                    "--env",
                    "NEXT_TELEMETRY_DISABLED=1",
                    "--env",
                    "npm_config_update_notifier=false",
                    "--env",
                    "npm_config_loglevel=http",
                    "--env",
                    "npm_config_cache=/tmp/npm-cache",
                    "--env",
                    "HTTPS_PROXY=http://daftar-registry:3128",
                    "--env",
                    "HTTP_PROXY=http://daftar-registry:3128",
                    "--env",
                    "NO_PROXY=localhost,127.0.0.1",
                    "--entrypoint",
                    "node",
                    IMAGE,
                    "-e",
                    "setTimeout(()=>process.exit(0),600000)",
                ],
                timeout=60,
            )
            self.online[identity] = True
            self.deadlines[identity] = started + 600
            return identity
        except ApiError:
            self.stop(identity)
            raise

    def upload(
        self,
        session_id: str,
        files: dict[str, bytes],
        *,
        executable_paths: set[str] | None = None,
        cwd: str = "/vercel",
    ) -> None:
        name = _session(session_id)
        if cwd not in {"/vercel", "/tmp/daftar-browser"}:
            raise _failure("EXECUTION_SOURCE_INVALID", "The local sandbox destination is invalid")
        if sum(map(len, files.values())) > MAX_SOURCE:
            raise _failure("EXECUTION_SOURCE_LIMIT", "Sandbox source exceeds its size limit")
        if self.online.get(session_id, True):
            allowed = {"package.json", "package-lock.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"}
            if cwd != "/vercel" or any(path.split("/")[-1] not in allowed for path in files):
                raise _failure(
                    "EXECUTION_NETWORK_ACTIVE", "Source cannot be uploaded while network is active"
                )
        if cwd != "/vercel":
            _docker(["exec", name, "mkdir", "-p", cwd])
        archive = io.BytesIO()
        with tarfile.open(fileobj=archive, mode="w") as tar:
            for path, content in files.items():
                safe_build_path(path)
                entry = tarfile.TarInfo(path)
                entry.size, entry.uid, entry.gid = len(content), 1000, 1000
                entry.mode = 0o755 if path in (executable_paths or set()) else 0o644
                tar.addfile(entry, io.BytesIO(content))
        _docker(
            ["exec", "-i", name, "tar", "-xf", "-", "-C", cwd, "--no-same-owner"],
            data=archive.getvalue(),
            timeout=60,
        )

    def network(self, session_id: str, *, dependencies: bool) -> None:
        name = _session(session_id)
        if dependencies:
            if self.online.get(session_id) is not True:
                raise _failure("EXECUTION_NETWORK_ACTIVE", "Dependency access cannot be re-enabled")
            return
        _docker(["network", "disconnect", "--force", name + "-net", name])
        try:
            networks = json.loads(
                _docker(["inspect", "--format", "{{json .NetworkSettings.Networks}}", name])
            )
        except (ValueError, TypeError):
            raise _failure(
                "EXECUTION_ISOLATION_UNVERIFIED", "Could not verify sandbox network isolation"
            ) from None
        if networks != {}:
            raise _failure("EXECUTION_ISOLATION_UNVERIFIED", "Sandbox still has network access")
        self.online[session_id] = False

    def launch(self, session_id: str, command: list[str]) -> str:
        name = _session(session_id)
        npm_ci = command == ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"]
        pnpm_ci = command == [
            "corepack",
            "pnpm",
            "install",
            "--frozen-lockfile",
            "--ignore-scripts",
            "--ignore-pnpmfile",
        ]
        if self.online.get(session_id, True) and not (
            npm_ci or pnpm_ci or command == BROWSER_INSTALL
        ):
            raise _failure(
                "EXECUTION_NETWORK_ACTIVE", "Project commands require an offline sandbox"
            )
        identity = "cmd_" + uuid.uuid4().hex
        try:
            process = subprocess.Popen(
                ["docker", "exec", name, *command],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                env=_docker_env(),
            )
        except OSError:
            raise _failure("EXECUTION_LOCAL_UNAVAILABLE", "Docker Desktop is unavailable") from None
        record = Command(session_id, process, timeout_seconds=450 if npm_ci or pnpm_ci else 300)
        record.reader = threading.Thread(target=record.drain, daemon=True)
        record.reader.start()
        self.commands[identity] = record
        return identity

    def wait(self, session_id: str, command_id: str, cancelled: Callable[[], bool]) -> int:
        record = self.commands.get(command_id)
        if record is None or record.session_id != session_id:
            raise _failure("EXECUTION_COMMAND_INVALID", "The local command is unavailable")
        deadline = min(
            time.monotonic() + record.timeout_seconds,
            self.deadlines.get(session_id, float("inf")),
        )
        while record.process.poll() is None:
            if cancelled():
                self.stop(session_id)
                raise ApiError(409, "EXECUTION_CANCELLED", "Execution was cancelled")
            if time.monotonic() >= deadline:
                self.stop(session_id)
                if record.reader:
                    record.reader.join(timeout=2)
                raise DockerCommandTimeout(bytes(record.output))
            time.sleep(0.1)
        if record.reader:
            record.reader.join(timeout=5)
        return int(record.process.returncode or 0)

    def logs(self, session_id: str, command_id: str) -> str:
        _session(session_id)
        record = self.commands.get(command_id)
        if record is None or record.session_id != session_id:
            raise _failure("EXECUTION_LOGS_UNAVAILABLE", "The local command log is unavailable")
        self.commands.pop(command_id)
        return redact_output(bytes(record.output))

    def read_file(self, session_id: str, path: str, *, limit: int = 2_000_000) -> bytes:
        name = _session(session_id)
        if path not in {"report.json", "interactions.json"} and not re.fullmatch(
            r"screens/(Mobile|Tablet|Desktop)\.jpg", path
        ):
            raise _failure("BROWSER_ARTIFACT_UNAVAILABLE", "The browser artifact path is invalid")
        script = (
            "const fs=require('fs');const p=process.argv[1],max=Number(process.argv[2]);"
            "const flags=fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK;"
            "const fd=fs.openSync(p,flags);"
            "const s=fs.fstatSync(fd);if(!s.isFile()||s.size>max)process.exit(2);"
            "process.stdout.write(fs.readFileSync(fd));fs.closeSync(fd);"
        )
        try:
            result = subprocess.run(
                [
                    "docker",
                    "exec",
                    name,
                    "node",
                    "-e",
                    script,
                    "/tmp/daftar-browser/" + path,
                    str(limit),
                ],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                timeout=10,
                check=False,
                env=_docker_env(),
            )
            if result.returncode or len(result.stdout) > limit:
                raise ValueError
            return result.stdout
        except (OSError, ValueError, subprocess.TimeoutExpired):
            raise _failure(
                "BROWSER_ARTIFACT_UNAVAILABLE", "Browser evidence could not be retained"
            ) from None

    def stop(self, session_id: str) -> None:
        name = _session(session_id)
        self.online.pop(session_id, None)
        self.deadlines.pop(session_id, None)
        for identity, command in list(self.commands.items()):
            if command.session_id == session_id:
                self.commands.pop(identity, None)
        for args in (
            ["rm", "-f", name],
            ["rm", "-f", name + "-proxy"],
            ["network", "rm", name + "-net"],
        ):
            try:
                _docker(list(args), timeout=15)
            except ApiError:
                logger.warning(
                    "Local sandbox cleanup could not remove a resource; check Docker Desktop"
                )
