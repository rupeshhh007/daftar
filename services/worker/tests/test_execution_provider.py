from __future__ import annotations

import base64
import io
import json
import tarfile
import uuid
from typing import Any

import httpx
import pytest
from daftar_api.errors import ApiError
from daftar_worker.execution_provider import (
    VercelExecutor,
    archive_sources,
    node_commands,
    pack_sources,
)


def archive(files: dict[str, bytes]) -> bytes:
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w:gz") as tar:
        for name, content in files.items():
            entry = tarfile.TarInfo(name)
            entry.size = len(content)
            tar.addfile(entry, io.BytesIO(content))
    return output.getvalue()


def test_archive_filters_secrets_and_applies_exact_pinned_changes() -> None:
    payload = archive(
        {
            "repo-sha/src/index.ts": b"before",
            "repo-sha/.env.local": b"do-not-transfer",
            "repo-sha/public/image.png": b"\x89PNG\x00",
        }
    )
    files = archive_sources(
        payload, [{"path": "src/index.ts", "before": "before", "after": "after"}]
    ).files
    assert files == {"src/index.ts": b"after", "public/image.png": b"\x89PNG\x00"}
    with tarfile.open(
        fileobj=io.BytesIO(base64.b64decode(pack_sources(files))), mode="r:gz"
    ) as packed:
        assert set(packed.getnames()) == set(files)
        for path, content in files.items():
            entry = packed.extractfile(path)
            assert entry is not None and entry.read() == content


@pytest.mark.parametrize("name", ["repo/../escape", "repo/src/index.ts\n", "../file"])
def test_unsafe_archive_paths_fail_or_never_transfer(name: str) -> None:
    try:
        files = archive_sources(archive({name: b"source"}), []).files
    except ApiError:
        return
    assert name not in files and not files


def test_pinned_patch_mismatch_and_symlinks_fail() -> None:
    with pytest.raises(ApiError, match="pinned"):
        archive_sources(
            archive({"repo/src/a": b"actual"}),
            [{"path": "src/a", "before": "other", "after": "new"}],
        )
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w:gz") as tar:
        entry = tarfile.TarInfo("repo/link")
        entry.type = tarfile.SYMTYPE
        entry.linkname = "/etc/passwd"
        tar.addfile(entry)
    with pytest.raises(ApiError):
        archive_sources(output.getvalue(), [])


def test_install_disables_scripts_and_only_selects_existing_check_scripts() -> None:
    manifest = json.dumps(
        {
            "scripts": {"build": "next build", "test": "vitest", "dev": "next dev"},
            "packageManager": "pnpm@10.13.1",
        }
    ).encode()
    install, checks = node_commands({"package.json": manifest, "pnpm-lock.yaml": b"lock"})
    assert "--ignore-scripts" in install and "--ignore-pnpmfile" in install
    assert [name for name, _ in checks] == ["test", "build"]
    with pytest.raises(ApiError):
        node_commands({"package.json": manifest})


@pytest.mark.parametrize("plan", ["pro", "enterprise", None])
def test_paid_or_unproven_teams_cannot_create_sandboxes(plan: str | None) -> None:
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        if request.url.path == "/v2/user":
            return httpx.Response(
                200, json={"user": {"billing": {"plan": "hobby"}, "defaultTeamId": "team_test"}}
            )
        return httpx.Response(200, json={"id": "team_test", "billing": {"plan": plan}})

    provider = VercelExecutor(
        "fixture-token", "team_test", "prj_test", transport=httpx.MockTransport(handler)
    )
    with pytest.raises(ApiError) as error:
        provider.create(uuid.uuid4())
    assert error.value.code == "EXECUTION_FREE_TIER_REQUIRED"
    assert "/v4/sandboxes" not in calls


@pytest.mark.parametrize(
    "team",
    [
        {"id": "team_other", "billing": {"plan": "hobby"}},
        {"team": {"id": "team_test", "billing": {"plan": "hobby"}}},
    ],
)
def test_unmatched_or_unrecognized_team_response_cannot_create_sandboxes(
    team: dict[str, Any],
) -> None:
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        if request.url.path == "/v2/user":
            return httpx.Response(
                200, json={"user": {"billing": {"plan": "hobby"}, "defaultTeamId": "team_test"}}
            )
        return httpx.Response(200, json=team)

    provider = VercelExecutor(
        "fixture-token", "team_test", "prj_test", transport=httpx.MockTransport(handler)
    )
    with pytest.raises(ApiError) as error:
        provider.create(uuid.uuid4())
    assert error.value.code == "EXECUTION_TEAM_UNVERIFIED"
    assert "/v4/sandboxes" not in calls


def test_real_transport_contract_keeps_credentials_out_of_vm_and_bounds_resources() -> None:
    bodies: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "api.vercel.com"
        assert request.headers["Authorization"] == "Bearer fixture-secret"
        assert request.url.path != "/v2/user"
        if request.url.path == "/v2/teams/team_test":
            return httpx.Response(200, json={"id": "team_test", "billing": {"plan": "hobby"}})
        bodies[request.url.path] = json.loads(request.content)
        if request.url.path == "/v4/sandboxes":
            return httpx.Response(200, json={"session": {"id": "sbx_fixture"}})
        return httpx.Response(200, json={"command": {"id": "cmd_fixture"}})

    provider = VercelExecutor(
        "fixture-secret", "team_test", "prj_test", transport=httpx.MockTransport(handler)
    )
    session = provider.create(uuid.uuid4())
    assert provider.launch(session, ["npm", "run", "build"]) == "cmd_fixture"
    created = bodies["/v4/sandboxes"]
    assert (
        created["persistent"] is False and created["timeout"] == 600_000 and created["ports"] == []
    )
    assert created["image"] == "vercel/sandbox/node:24"
    assert "runtime" not in created
    assert created["networkPolicy"] == {"mode": "deny-all"}
    assert "env" not in created and "source" not in created
    launched = bodies[f"/v2/sandboxes/sessions/{session}/cmd"]
    assert launched["env"]["CI"] == "true"
    assert "fixture-secret" not in json.dumps(bodies)
    assert "/v2/user" not in bodies


def test_wait_reobserves_same_command_after_long_poll_timeout_without_replaying() -> None:
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.method)
        assert request.method == "GET"
        assert request.url.params["wait"] == "true"
        assert request.url.params["teamId"] == "team_test"
        if len(calls) == 1:
            raise httpx.ReadTimeout("fixture long poll", request=request)
        return httpx.Response(200, json={"command": {"exitCode": 0}})

    provider = VercelExecutor(
        "fixture-token", "team_test", "prj_test", transport=httpx.MockTransport(handler)
    )
    assert provider.wait("sbx_fixture", "cmd_fixture", lambda: False) == 0
    assert calls == ["GET", "GET"]


def test_upload_uses_gzip_bytes_and_stop_declares_json_content_type() -> None:
    paths = []

    def handler(request: httpx.Request) -> httpx.Response:
        paths.append(request.url.path)
        if request.url.path.endswith("/fs/write"):
            assert request.headers["Content-Type"] == "application/gzip"
            assert request.headers["x-cwd"] == "/vercel"
            with tarfile.open(fileobj=io.BytesIO(request.content), mode="r:gz") as tar:
                assert tar.getnames() == ["package.json"]
                file = tar.extractfile("package.json")
                assert file is not None and file.read() == b'{"private":true}'
        else:
            assert request.url.path.endswith("/stop")
            assert request.headers["Content-Type"] == "application/json"
        return httpx.Response(200, json={})

    provider = VercelExecutor(
        "fixture-token", "team_test", "prj_test", transport=httpx.MockTransport(handler)
    )
    provider.upload("sbx_fixture", {"package.json": b'{"private":true}'})
    provider.stop("sbx_fixture")
    assert len(paths) == 2


def test_archive_redirect_is_repository_pinned_and_never_forwards_credentials(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import urllib.error
    import urllib.request
    from email.message import Message

    from daftar_worker.execution_provider import download_archive

    sha = "a" * 40
    requests = []

    class Opener:
        def open(self, request: Any, *, timeout: int) -> io.BytesIO:
            requests.append(request)
            if len(requests) == 1:
                headers = Message()
                headers["Location"] = (
                    f"https://codeload.github.com/owner/repo/legacy.tar.gz/{sha}?token=fixture-signed-url"
                )
                raise urllib.error.HTTPError(request.full_url, 302, "Redirect", headers, None)
            return io.BytesIO(b"archive-fixture")

    monkeypatch.setattr(urllib.request, "build_opener", lambda *_: Opener())
    assert download_archive("/repos/owner/repo", sha, "fixture-github-token") == b"archive-fixture"
    assert requests[0].get_header("Authorization") == "Bearer fixture-github-token"
    assert requests[1].get_header("Authorization") is None


def test_archive_redirect_rejects_unrelated_destinations(monkeypatch: pytest.MonkeyPatch) -> None:
    import urllib.error
    import urllib.request
    from email.message import Message

    from daftar_worker.execution_provider import download_archive

    class Opener:
        def open(self, request: Any, *, timeout: int) -> io.BytesIO:
            headers = Message()
            headers["Location"] = "https://attacker.example/steal?token=private"
            raise urllib.error.HTTPError(request.full_url, 302, "Redirect", headers, None)

    monkeypatch.setattr(urllib.request, "build_opener", lambda *_: Opener())
    with pytest.raises(ApiError) as error:
        download_archive("/repos/owner/repo", "a" * 40, "fixture-token")
    assert "private" not in str(error.value) and "attacker" not in str(error.value)


def test_executable_source_modes_survive_patch_and_upload() -> None:
    output = io.BytesIO()
    with tarfile.open(fileobj=output, mode="w:gz") as tar:
        entry = tarfile.TarInfo("repo/scripts/check.sh")
        entry.mode = 0o755
        entry.size = 3
        tar.addfile(entry, io.BytesIO(b"old"))
    bundle = archive_sources(
        output.getvalue(), [{"path": "scripts/check.sh", "before": "old", "after": "new"}]
    )
    assert bundle.executable_paths == {"scripts/check.sh"}
    with tarfile.open(
        fileobj=io.BytesIO(base64.b64decode(pack_sources(bundle.files, bundle.executable_paths))),
        mode="r:gz",
    ) as tar:
        assert tar.getmember("scripts/check.sh").mode == 0o755


@pytest.mark.parametrize("status", [401, 403])
def test_expired_or_insufficient_vercel_access_explains_reconnection_without_leaking_credentials(
    status: int,
) -> None:
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        return httpx.Response(status, json={"error": {"message": "fixture-token-is-private"}})

    provider = VercelExecutor(
        "fixture-token-is-private", "team_test", "prj_test", transport=httpx.MockTransport(handler)
    )
    with pytest.raises(ApiError) as error:
        provider.create(uuid.uuid4())
    assert error.value.code == "EXECUTION_ACCESS_REQUIRED"
    assert "Reconnect" in error.value.message
    assert "fixture-token-is-private" not in error.value.message
    assert calls == ["/v2/teams/team_test"]
