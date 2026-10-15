from __future__ import annotations

import subprocess
import uuid
from pathlib import Path

import pytest
from daftar_api.config import Settings
from daftar_api.errors import ApiError
from daftar_api.models import RepositoryRegistration
from daftar_api.repositories import collect_diff, create_isolated_worktree, inspect_repository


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
