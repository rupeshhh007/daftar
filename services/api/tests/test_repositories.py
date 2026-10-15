from __future__ import annotations

import subprocess
import uuid
from datetime import UTC, datetime
from pathlib import Path

import pytest
from daftar_api.codex_runtime import CodingRuntime
from daftar_api.config import Settings
from daftar_api.domain import CodingSessionState
from daftar_api.errors import ApiError
from daftar_api.models import CodingSession, RepositoryRegistration, UsageRecord
from daftar_api.repositories import collect_diff, create_isolated_worktree, inspect_repository
from fastapi.testclient import TestClient
from sqlalchemy import delete
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session


def run_git(path: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=path, check=True, capture_output=True, text=True)


def test_repository_validation_and_isolated_worktree(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    repository_path = tmp_path / "source"
    repository_path.mkdir()
    run_git(repository_path, "init")
    run_git(repository_path, "config", "user.email", "test@example.com")
    run_git(repository_path, "config", "user.name", "Test")
    (repository_path / "README.md").write_text("before\n", encoding="utf-8")
    run_git(repository_path, "add", "README.md")
    run_git(repository_path, "commit", "-m", "initial")

    root, branch, dirty = inspect_repository(str(repository_path))
    assert root == repository_path.resolve()
    assert branch is not None
    assert dirty is False

    runtime_root = tmp_path / "runtime-worktrees"
    settings = Settings(runtime_worktree_root=runtime_root)
    monkeypatch.setattr("daftar_api.repositories.get_settings", lambda: settings)
    registration = RepositoryRegistration(
        id=uuid.uuid4(),
        canonical_path=str(root),
        display_name="source",
        current_branch=branch,
        dirty=False,
    )
    workspace = create_isolated_worktree(registration, uuid.uuid4())
    (workspace / "README.md").write_text("after\n", encoding="utf-8")
    diff, stat = collect_diff(workspace)
    assert "-before" in diff
    assert "+after" in diff
    assert "README.md" in stat
    assert (repository_path / "README.md").read_text(encoding="utf-8") == "before\n"


def test_repository_registration_rejects_subdirectory(tmp_path: Path) -> None:
    repository_path = tmp_path / "source"
    child = repository_path / "child"
    child.mkdir(parents=True)
    run_git(repository_path, "init")
    with pytest.raises(ApiError) as raised:
        inspect_repository(str(child))
    assert raised.value.code == "INVALID_REPOSITORY_ROOT"


def test_diff_evidence_includes_untracked_renamed_deleted_and_binary_files(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    repository_path = tmp_path / "source"
    repository_path.mkdir()
    run_git(repository_path, "init")
    run_git(repository_path, "config", "user.email", "test@example.com")
    run_git(repository_path, "config", "user.name", "Test")
    (repository_path / ".gitignore").write_text("ignored/\n", encoding="utf-8")
    (repository_path / "README.md").write_text("before\n", encoding="utf-8")
    (repository_path / "delete-me.txt").write_text("delete me\n", encoding="utf-8")
    (repository_path / "old-name.py").write_text("VALUE = 1\n", encoding="utf-8")
    run_git(repository_path, "add", ".")
    run_git(repository_path, "commit", "-m", "initial")

    runtime_root = tmp_path / "runtime-worktrees"
    settings = Settings(runtime_worktree_root=runtime_root)
    monkeypatch.setattr("daftar_api.repositories.get_settings", lambda: settings)
    registration = RepositoryRegistration(
        id=uuid.uuid4(),
        canonical_path=str(repository_path.resolve()),
        display_name="source",
        current_branch="main",
        dirty=False,
    )
    workspace = create_isolated_worktree(registration, uuid.uuid4())
    (workspace / "README.md").write_text("after\n", encoding="utf-8")
    run_git(workspace, "mv", "old-name.py", "new-name.py")
    (workspace / "delete-me.txt").unlink()
    (workspace / "feature.py").write_text(
        "def feature() -> bool:\n    return True\n", encoding="utf-8"
    )
    tests = workspace / "tests"
    tests.mkdir()
    (tests / "test_feature.py").write_text(
        "from feature import feature\n\n\ndef test_feature():\n    assert feature()\n",
        encoding="utf-8",
    )
    (workspace / "asset.bin").write_bytes(b"\x00\x01\x02new-binary\xff")
    ignored = workspace / "ignored"
    ignored.mkdir()
    (ignored / "private.txt").write_text("not evidence\n", encoding="utf-8")

    diff, stat = collect_diff(workspace)

    assert "README.md" in diff
    assert "deleted file mode" in diff
    assert "rename from old-name.py" in diff
    assert "rename to new-name.py" in diff
    assert "feature.py" in diff
    assert "test_feature.py" in diff
    assert "asset.bin" in diff
    assert "GIT binary patch" in diff
    assert "ignored/private.txt" not in diff
    assert "D\tdelete-me.txt" in stat
    assert "R100\told-name.py\tnew-name.py" in stat
    assert 'A\t"feature.py"' in stat
    assert 'A\t"tests/test_feature.py"' in stat
    assert 'A\t"asset.bin"' in stat
    assert "ignored/private.txt" not in stat


def test_diff_evidence_rejects_oversized_untracked_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    repository_path = tmp_path / "source"
    repository_path.mkdir()
    run_git(repository_path, "init")
    run_git(repository_path, "config", "user.email", "test@example.com")
    run_git(repository_path, "config", "user.name", "Test")
    (repository_path / "README.md").write_text("before\n", encoding="utf-8")
    run_git(repository_path, "add", "README.md")
    run_git(repository_path, "commit", "-m", "initial")

    runtime_root = tmp_path / "runtime-worktrees"
    settings = Settings(runtime_worktree_root=runtime_root)
    monkeypatch.setattr("daftar_api.repositories.get_settings", lambda: settings)
    monkeypatch.setattr("daftar_api.repositories.MAX_DIFF_FILE_BYTES", 8)
    registration = RepositoryRegistration(
        id=uuid.uuid4(),
        canonical_path=str(repository_path.resolve()),
        display_name="source",
        current_branch="main",
        dirty=False,
    )
    workspace = create_isolated_worktree(registration, uuid.uuid4())
    (workspace / "too-large.txt").write_text("more than eight bytes", encoding="utf-8")

    with pytest.raises(ApiError) as raised:
        collect_diff(workspace)
    assert raised.value.code == "DIFF_EVIDENCE_TOO_LARGE"


def test_completed_session_response_retains_modified_source_and_new_test(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    database_engine: Engine,
    client: TestClient,
) -> None:
    repository_path = tmp_path / "source"
    repository_path.mkdir()
    run_git(repository_path, "init")
    run_git(repository_path, "config", "user.email", "test@example.com")
    run_git(repository_path, "config", "user.name", "Test")
    (repository_path / "app.py").write_text("VALUE = 1\n", encoding="utf-8")
    run_git(repository_path, "add", "app.py")
    run_git(repository_path, "commit", "-m", "initial")

    runtime_root = tmp_path / "runtime-worktrees"
    settings = Settings(runtime_worktree_root=runtime_root)
    monkeypatch.setattr("daftar_api.repositories.get_settings", lambda: settings)
    repository_id = uuid.uuid4()
    session_id = uuid.uuid4()
    with Session(database_engine) as db, db.begin():
        db.add(
            RepositoryRegistration(
                id=repository_id,
                canonical_path=str(repository_path.resolve()),
                display_name="source",
                current_branch="main",
                dirty=False,
            )
        )
        db.add(
            CodingSession(
                id=session_id,
                repository_id=repository_id,
                task="Add an endpoint and test",
                model="gpt-test",
                mode="workspace_write",
                state=CodingSessionState.RUNNING.value,
                started_at=datetime.now(UTC),
            )
        )

    registration = RepositoryRegistration(
        id=repository_id,
        canonical_path=str(repository_path.resolve()),
        display_name="source",
        current_branch="main",
        dirty=False,
    )
    workspace = create_isolated_worktree(registration, session_id)
    (workspace / "app.py").write_text("VALUE = 2\n", encoding="utf-8")
    (workspace / "endpoint.py").write_text("def health():\n    return 'ok'\n", encoding="utf-8")
    tests = workspace / "tests"
    tests.mkdir()
    (tests / "test_endpoint.py").write_text(
        "from endpoint import health\n\n\ndef test_health():\n    assert health() == 'ok'\n",
        encoding="utf-8",
    )
    diff, stat = collect_diff(workspace)
    CodingRuntime()._finish_session(
        session_id, "completed", "Implemented endpoint and test", diff, stat, datetime.now(UTC)
    )

    try:
        origin = "http://localhost:5173"
        local_session = client.post("/api/v1/runtime/session", headers={"Origin": origin})
        assert local_session.status_code == 200
        response = client.get(
            f"/api/v1/runtime/coding-sessions/{session_id}", headers={"Origin": origin}
        )
        assert response.status_code == 200
        body = response.json()
        assert body["state"] == CodingSessionState.COMPLETED.value
        assert "app.py" in body["diff_text"]
        assert "endpoint.py" in body["diff_text"]
        assert "tests/test_endpoint.py" in body["diff_text"]
        assert 'A\t"endpoint.py"' in body["diff_stat"]
        assert 'A\t"tests/test_endpoint.py"' in body["diff_stat"]
    finally:
        with Session(database_engine) as db, db.begin():
            db.execute(delete(UsageRecord).where(UsageRecord.session_id == session_id))
            db.execute(delete(CodingSession).where(CodingSession.id == session_id))
            db.execute(
                delete(RepositoryRegistration).where(RepositoryRegistration.id == repository_id)
            )
