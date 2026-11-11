from __future__ import annotations

import hashlib
import json
import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from daftar_api.config import get_settings
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.framework_references import GUIDE_ROOT
from daftar_api.models import MissionAutopilot, TeamBuild
from daftar_worker import execution_provider
from daftar_worker import framework_guides as module
from daftar_worker.team_build_worker import TeamBuildWorker
from test_github import SHA
from test_github import github_team as github_team
from test_team import team_clients as team_clients
from test_team_builds import build_team as build_team
from test_team_builds import start

INSTRUCTIONS = "Read node_modules/next/dist/docs/ before editing. Explicit fixture."


@pytest.mark.parametrize("failure", [None, "install", "reader", "cancel"])
def test_consented_preflight_retains_reads_before_generation_and_always_stops(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
    failure: str | None,
) -> None:
    monkeypatch.setenv("DAFTAR_TEAM_EXECUTION_ENABLED", "true")
    monkeypatch.setenv("DAFTAR_EXECUTION_VERCEL_TOKEN", "fixture-vercel-token")
    monkeypatch.setenv("DAFTAR_EXECUTION_VERCEL_TEAM_ID", "team_fixture")
    monkeypatch.setenv("DAFTAR_EXECUTION_VERCEL_PROJECT_ID", "prj_fixture")
    get_settings.cache_clear()
    identity = uuid.UUID(start(build_team)["id"])
    claimed = TeamBuildWorker().claim()
    assert claimed and claimed[0] == identity
    _, lease = claimed
    with SessionLocal() as db, db.begin():
        build = db.get(TeamBuild, identity)
        assert build
        pilot = MissionAutopilot(
            project_id=build.project_id,
            plan_id=build.plan_id,
            requested_by=build.requested_by,
            idempotency_key="explicit-preflight-fixture",
            state="BUILDING",
            phase="Fixture only",
            max_attempts=1,
            execution_backend="vercel",
            consented_at=datetime.now(UTC),
        )
        db.add(pilot)
        db.flush()
        build.autopilot_id = pilot.id
    files = {
        "AGENTS.md": INSTRUCTIONS.encode(),
        "package.json": b'{"scripts":{"build":"next build"}}',
        "package-lock.json": b"Explicit fixture lock",
        "app/page.tsx": b"fixture source",
    }
    monkeypatch.setattr(execution_provider, "download_archive", lambda *_: b"archive fixture")
    monkeypatch.setattr(
        execution_provider,
        "archive_sources",
        lambda *_: execution_provider.SourceBundle(files, set()),
    )
    calls: list[Any] = []
    stopped = False

    class Executor:
        def create(self, *_: Any) -> str:
            calls.append("create")
            return "sandbox-fixture"

        def upload(self, _: str, source: dict[str, bytes]) -> None:
            calls.append(("upload", set(source)))
            if "app/page.tsx" in source:
                assert ("network", False) in calls

        def network(self, _: str, *, dependencies: bool) -> None:
            calls.append(("network", dependencies))

        def launch(self, _: str, command: list[str]) -> str:
            calls.append(command)
            assert command[0] in {"npm", "node"}
            if command[0] == "npm":
                assert "--ignore-scripts" in command
                return "install"
            assert command == ["node", "-e", module.READ_GUIDES, json.dumps(module.GUIDES)]
            return "reader"

        def wait(self, _: str, command: str, cancelled: Any) -> int:
            calls.append(command)
            return 1 if failure == command else 0

        def read_file(self, *_: Any, **__: Any) -> bytes:
            return json.dumps(
                {
                    "version": "16.2.9",
                    "instruction_sha256": hashlib.sha256(INSTRUCTIONS.encode()).hexdigest(),
                    "guides": [
                        {
                            "path": GUIDE_ROOT + path,
                            "content": "Explicit guide fixture",
                            "sha256": hashlib.sha256(b"Explicit guide fixture").hexdigest(),
                        }
                        for path in module.GUIDES
                    ],
                }
            ).encode()

        def stop(self, _: str) -> None:
            nonlocal stopped
            stopped = True

    monkeypatch.setattr(module, "executor_for", lambda _: Executor())

    def run() -> list[dict[str, Any]]:
        return module.inspect_framework_guides(
            get_settings(),
            identity,
            lease,
            "unused",
            "/repos/fixture/repo",
            SHA,
            INSTRUCTIONS,
            lambda: failure == "cancel" and "install" in calls,
            lambda: None,
        )

    if failure:
        with pytest.raises(ApiError):
            run()
    else:
        reads = run()
        with SessionLocal() as db:
            build = db.get(TeamBuild, identity)
            assert build and build.source_inspections == reads
            assert len(reads) == 3
            assert all(read["inspection_exit_code"] == 0 for read in reads)
            assert all(read["inspection_session"] == "sandbox-fixture" for read in reads)
            assert all(read["commit"] == SHA for read in reads)
    assert stopped


def test_source_only_build_cannot_transfer_extra_source_for_guides(
    build_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    identity = uuid.UUID(start(build_team)["id"])
    claimed = TeamBuildWorker().claim()
    assert claimed
    monkeypatch.setattr(
        execution_provider,
        "download_archive",
        lambda *_: pytest.fail("No execution consent: no source transfer"),
    )
    with pytest.raises(ApiError, match="consent"):
        module.inspect_framework_guides(
            get_settings(),
            identity,
            claimed[1],
            "unused",
            "/repos/fixture/repo",
            SHA,
            INSTRUCTIONS,
            lambda: False,
            lambda: None,
        )
