"""Bounded Vercel execution transport. Credentials stay in the control process."""

from __future__ import annotations

import base64
import gzip
import io
import json
import re
import tarfile
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import httpx
from daftar_api.errors import ApiError
from daftar_api.team_build_schemas import safe_build_path

from daftar_worker.team_build_worker import check_source_credentials

MAX_ARCHIVE = 50_000_000
MAX_SOURCE = 100_000_000
MAX_LOG = 150_000
REGISTRIES = ["registry.npmjs.org", "registry.yarnpkg.com"]


@dataclass(frozen=True)
class SourceBundle:
    files: dict[str, bytes]
    executable_paths: set[str]


def archive_sources(archive: bytes, changes: list[dict[str, Any]]) -> SourceBundle:
    """Read regular archive entries in memory; never extract repository paths on the host."""
    if len(archive) > MAX_ARCHIVE:
        raise ApiError(413, "EXECUTION_SOURCE_LIMIT", "Repository archive is too large")
    files: dict[str, bytes] = {}
    executable_paths: set[str] = set()
    total = 0
    root: str | None = None
    try:
        with gzip.GzipFile(fileobj=io.BytesIO(archive)) as compressed:
            unpacked = compressed.read(MAX_SOURCE + 5_000_001)
        if len(unpacked) > MAX_SOURCE + 5_000_000:
            raise ValueError
        with tarfile.open(fileobj=io.BytesIO(unpacked), mode="r:") as source:
            for number, member in enumerate(source):
                if number >= 5000:
                    raise ValueError
                if len(member.name) > 1000 or (member.isdir() and member.size):
                    raise ValueError
                parts = member.name.rstrip("/").split("/", 1)
                if root is None:
                    root = parts[0]
                    if root in {"", ".", ".."} or not re.fullmatch(r"[A-Za-z0-9._-]+", root):
                        raise ValueError
                if parts[0] != root or len(parts) == 1 or member.isdir():
                    if parts[0] != root:
                        raise ValueError
                    continue
                path = parts[1]
                total += member.size
                if total > MAX_SOURCE or member.size > 10_000_000:
                    raise ValueError
                if any(part in {"", ".", ".."} for part in path.split("/")):
                    raise ValueError
                if not member.isfile():
                    raise ValueError
                try:
                    safe_build_path(path)
                except ValueError:
                    continue
                if path in files or member.size > 10_000_000 or len(files) >= 2000:
                    raise ValueError
                entry = source.extractfile(member)
                if entry is None:
                    raise ValueError
                content = entry.read(10_000_001)
                if len(content) != member.size:
                    raise ValueError
                check_source_credentials(content.decode("utf-8", errors="ignore"))
                files[path] = content
                if member.mode & 0o111:
                    executable_paths.add(path)
    except (tarfile.TarError, ValueError, OSError):
        raise ApiError(
            422, "EXECUTION_SOURCE_INVALID", "Repository archive exceeds supported safe file limits"
        ) from None
    for change in changes:
        path = safe_build_path(change["path"])
        before = change["before"]
        if files.get(path) != (before.encode() if before is not None else None):
            raise ApiError(
                409,
                "EXECUTION_SOURCE_MISMATCH",
                "The patch does not match the pinned repository source",
            )
        if change["after"] is None:
            files.pop(path, None)
            executable_paths.discard(path)
        else:
            check_source_credentials(change["after"])
            files[path] = change["after"].encode()
    if sum(len(content) for content in files.values()) > MAX_SOURCE:
        raise ApiError(413, "EXECUTION_SOURCE_LIMIT", "Patched source is too large")
    return SourceBundle(files=files, executable_paths=executable_paths)


def pack_sources(files: dict[str, bytes], executable_paths: set[str] | None = None) -> str:
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w:gz") as archive:
        for path, content in files.items():
            safe_build_path(path)
            entry = tarfile.TarInfo(path)
            entry.size = len(content)
            entry.mode = 0o755 if path in (executable_paths or set()) else 0o644
            archive.addfile(entry, io.BytesIO(content))
    return base64.b64encode(output.getvalue()).decode()


def node_commands(files: dict[str, bytes]) -> tuple[list[str], list[tuple[str, list[str]]]]:
    try:
        manifest = json.loads(files["package.json"])
        scripts = manifest["scripts"]
        if not isinstance(scripts, dict) or not isinstance(scripts.get("build"), str):
            raise ValueError
        manager = manifest.get("packageManager", "")
        if manager and not re.fullmatch(
            r"(?:npm|pnpm)@\d+\.\d+\.\d+(?:\+sha(?:224|512)\.[a-f0-9]+)?", manager
        ):
            raise ValueError
        if "pnpm-lock.yaml" in files:
            if manager and not manager.startswith("pnpm@"):
                raise ValueError
            install = [
                "corepack",
                "pnpm",
                "install",
                "--frozen-lockfile",
                "--ignore-scripts",
                "--ignore-pnpmfile",
            ]
            runner = ["corepack", "pnpm", "run"]
        elif "package-lock.json" in files:
            if manager and not manager.startswith("npm@"):
                raise ValueError
            install = ["npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"]
            runner = ["npm", "run"]
        else:
            raise ValueError
        checks = [
            (name, [*runner, name])
            for name in ("typecheck", "lint", "test", "build")
            if isinstance(scripts.get(name), str)
        ]
        return install, checks
    except (KeyError, ValueError, TypeError):
        raise ApiError(
            422,
            "EXECUTION_PROJECT_UNSUPPORTED",
            "Verification requires a Node project with a build script and npm or pnpm lockfile",
        ) from None


class VercelExecutor:
    def __init__(
        self,
        token: str,
        team_id: str,
        project_id: str,
        *,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self._token = token
        self.team_id = team_id
        self.project_id = project_id
        self._transport = transport

    def request(
        self,
        method: str,
        path: str,
        body: Any = None,
        *,
        headers: dict[str, str] | None = None,
        content: bytes | None = None,
        query: dict[str, str] | None = None,
        timeout: float = 30,
        limit: int = 2_000_000,
    ) -> Any:
        try:
            with (
                httpx.Client(
                    timeout=timeout, follow_redirects=False, transport=self._transport
                ) as client,
                client.stream(
                    method,
                    "https://api.vercel.com" + path,
                    params={"teamId": self.team_id, **(query or {})},
                    headers={
                        "Authorization": f"Bearer {self._token}",
                        "Content-Type": "application/json",
                        **(headers or {}),
                    },
                    json=body if content is None else None,
                    content=content,
                ) as response,
            ):
                if response.status_code in {401, 403}:
                    raise ApiError(
                        409,
                        "EXECUTION_ACCESS_REQUIRED",
                        "Vercel denied access to the configured team or project. "
                        "Reconnect the sandbox token and check its scope.",
                    )
                if not response.is_success:
                    raise ApiError(
                        502,
                        "EXECUTION_PROVIDER_UNAVAILABLE",
                        f"Vercel execution request failed ({response.status_code})",
                    )
                data = bytearray()
                for chunk in response.iter_bytes():
                    data.extend(chunk)
                    if len(data) > limit:
                        raise ApiError(
                            413,
                            "EXECUTION_RESPONSE_LIMIT",
                            "Execution response exceeded its supported limit",
                        )
            return json.loads(data) if data else {}
        except (httpx.HTTPError, ValueError):
            raise ApiError(
                502,
                "EXECUTION_CONNECTION_LOST",
                "Execution connection failed; the command will not be replayed automatically",
            ) from None

    def assert_free_account(self) -> None:
        # Unlike /v2/user, Get a Team returns the resource directly.
        team = self.request("GET", "/v2/teams/" + self.team_id)
        if team.get("id") != self.team_id:
            raise ApiError(
                409,
                "EXECUTION_TEAM_UNVERIFIED",
                "Vercel did not confirm the configured team ID; check the token's team scope",
            )
        billing = team.get("billing")
        plan = billing.get("plan") if isinstance(billing, dict) else None
        if plan != "hobby":
            raise ApiError(
                409,
                "EXECUTION_FREE_TIER_REQUIRED",
                "The configured Vercel team must report Hobby billing; "
                + (
                    "Vercel reported a paid plan"
                    if plan in {"pro", "enterprise"}
                    else "billing metadata was unavailable"
                ),
            )

    def create(self, verification_id: uuid.UUID) -> str:
        self.assert_free_account()
        result = self.request(
            "POST",
            "/v4/sandboxes",
            {
                "name": f"daftar-{verification_id}",
                "projectId": self.project_id,
                "image": "vercel/sandbox/node:24",
                "resources": {"vcpus": 2, "memory": 4096},
                "timeout": 600_000,
                "persistent": False,
                "ports": [],
                "networkPolicy": {"mode": "deny-all"},
            },
        )
        session_id = result.get("session", {}).get("id", "")
        if not re.fullmatch(r"sbx_[A-Za-z0-9]+", session_id):
            raise ApiError(
                502, "EXECUTION_SESSION_INVALID", "Vercel did not return a usable execution session"
            )
        return str(session_id)

    def upload(
        self,
        session_id: str,
        files: dict[str, bytes],
        *,
        executable_paths: set[str] | None = None,
        cwd: str = "/vercel",
    ) -> None:
        self.request(
            "POST",
            f"/v2/sandboxes/sessions/{session_id}/fs/write",
            content=base64.b64decode(pack_sources(files, executable_paths)),
            headers={"x-cwd": cwd, "Content-Type": "application/gzip"},
        )

    def network(self, session_id: str, *, dependencies: bool) -> None:
        policy: dict[str, Any] = {"mode": "deny-all"}
        if dependencies:
            policy = {
                "mode": "custom",
                "allowedDomains": REGISTRIES,
                "allowedCIDRs": [],
                "deniedCIDRs": [],
            }
        self.request("POST", f"/v2/sandboxes/sessions/{session_id}/network-policy", policy)

    def launch(self, session_id: str, command: list[str]) -> str:
        result = self.request(
            "POST",
            f"/v2/sandboxes/sessions/{session_id}/cmd",
            {
                "command": command[0],
                "args": command[1:],
                "cwd": "/vercel",
                "timeout": 240_000,
                "wait": False,
                "env": {
                    "CI": "true",
                    "NEXT_TELEMETRY_DISABLED": "1",
                    "NPM_CONFIG_UPDATE_NOTIFIER": "false",
                },
            },
        )
        command_id = result.get("command", {}).get("id", "")
        if not re.fullmatch(r"cmd_[A-Za-z0-9]+", command_id):
            raise ApiError(
                502, "EXECUTION_COMMAND_INVALID", "Execution command identity was not returned"
            )
        return str(command_id)

    def wait(self, session_id: str, command_id: str, cancelled: Callable[[], bool]) -> int:
        deadline = time.monotonic() + 260
        while time.monotonic() < deadline:
            if cancelled():
                raise ApiError(409, "EXECUTION_CANCELLED", "Execution was cancelled")
            try:
                command = self.request(
                    "GET",
                    f"/v2/sandboxes/sessions/{session_id}/cmd/{command_id}",
                    query={"wait": "true"},
                    timeout=5,
                ).get("command", {})
            except ApiError as error:
                if error.code != "EXECUTION_CONNECTION_LOST":
                    raise
                # Re-observe the same command after a bounded long-poll timeout.
                # The command POST is never replayed.
                continue
            code = command.get("exitCode")
            if type(code) is int:
                return int(code)
            time.sleep(2)
        raise ApiError(504, "EXECUTION_COMMAND_TIMEOUT", "Execution command exceeded its deadline")

    def logs(self, session_id: str, command_id: str) -> str:
        # The provider's log endpoint is NDJSON, not a normal JSON object.
        try:
            with (
                httpx.Client(
                    timeout=20, follow_redirects=False, transport=self._transport
                ) as client,
                client.stream(
                    "GET",
                    f"https://api.vercel.com/v2/sandboxes/sessions/{session_id}/cmd/{command_id}/logs",
                    params={"teamId": self.team_id},
                    headers={"Authorization": f"Bearer {self._token}"},
                ) as response,
            ):
                if not response.is_success:
                    raise ValueError
                lines: list[str] = []
                size = 0
                for line in response.iter_lines():
                    size += len(line)
                    if size > 1_000_000:
                        lines.append("\n[Log limit reached]\n")
                        break
                    item = json.loads(line)
                    if item.get("stream") in {"stdout", "stderr"} and isinstance(
                        item.get("data"), str
                    ):
                        lines.append(item["data"])
            result = "".join(lines)
            result = re.sub(
                r"\b(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b",
                "[REDACTED]",
                result,
            )
            result = re.sub(r"(?i)(bearer\s+)[A-Za-z0-9._~-]+", r"\1[REDACTED]", result)
            return (
                ("[Earlier log output omitted]\n" + result[-MAX_LOG:])
                if len(result) > MAX_LOG
                else result
            )
        except (httpx.HTTPError, ValueError):
            raise ApiError(
                502, "EXECUTION_LOGS_UNAVAILABLE", "Command logs could not be retained"
            ) from None

    def stop(self, session_id: str) -> None:
        self.request("POST", f"/v2/sandboxes/sessions/{session_id}/stop")

    def read_file(self, session_id: str, path: str, *, limit: int = 2_000_000) -> bytes:
        try:
            with (
                httpx.Client(
                    timeout=20, follow_redirects=False, transport=self._transport
                ) as client,
                client.stream(
                    "POST",
                    f"https://api.vercel.com/v2/sandboxes/sessions/{session_id}/fs/read",
                    params={"teamId": self.team_id},
                    headers={"Authorization": f"Bearer {self._token}"},
                    json={"path": path, "cwd": "/tmp/daftar-browser"},
                ) as response,
            ):
                if not response.is_success:
                    raise ValueError
                result = bytearray()
                for chunk in response.iter_bytes():
                    result.extend(chunk)
                    if len(result) > limit:
                        raise ValueError
            return bytes(result)
        except (httpx.HTTPError, ValueError):
            raise ApiError(
                502,
                "BROWSER_ARTIFACT_UNAVAILABLE",
                "Browser evidence exceeded its limit or could not be retained",
            ) from None


def download_archive(prefix: str, sha: str, token: str) -> bytes:
    """Follow GitHub's archive redirect without forwarding credentials or logging signed URLs."""
    import urllib.error
    import urllib.parse
    import urllib.request

    if not re.fullmatch(r"/repos/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", prefix) or not re.fullmatch(
        r"[0-9a-f]{40}", sha
    ):
        raise ApiError(422, "EXECUTION_REVISION_INVALID", "Repository revision is invalid")

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(
            self, req: Any, fp: Any, code: Any, msg: Any, headers: Any, newurl: Any
        ) -> None:
            return None

    opener = urllib.request.build_opener(NoRedirect)
    try:
        request = urllib.request.Request(
            "https://api.github.com" + prefix + "/tarball/" + sha,
            headers={
                "Authorization": f"Bearer {token}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2026-03-10",
            },
        )
        try:
            response = opener.open(request, timeout=30)
        except urllib.error.HTTPError as redirect:
            if redirect.code != 302:
                raise ValueError from None
            location = redirect.headers.get("Location", "")
            redirect.close()
            parsed = urllib.parse.urlsplit(location)
            repository_path = prefix.removeprefix("/repos") + "/"
            if (
                parsed.scheme != "https"
                or parsed.hostname != "codeload.github.com"
                or parsed.port not in {None, 443}
                or parsed.username
                or parsed.password
                or not parsed.path.startswith(repository_path)
                or not parsed.path.endswith("/" + sha)
            ):
                raise ValueError from None
            response = opener.open(urllib.request.Request(location), timeout=30)
        with response:
            content = response.read(MAX_ARCHIVE + 1)
            if len(content) > MAX_ARCHIVE:
                raise ValueError
            return bytes(content)
    except (urllib.error.URLError, OSError, ValueError):
        raise ApiError(
            502,
            "EXECUTION_ARCHIVE_UNAVAILABLE",
            "The pinned repository archive could not be read within supported limits",
        ) from None
