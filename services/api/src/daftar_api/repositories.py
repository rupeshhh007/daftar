from __future__ import annotations

import json
import subprocess
import uuid
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from daftar_api.config import get_settings
from daftar_api.errors import ApiError
from daftar_api.models import RepositoryRegistration

MAX_DIFF_FILE_BYTES = 1_000_000
MAX_DIFF_TOTAL_BYTES = 5_000_000
MAX_CHANGED_FILES = 500


def _git(
    *args: str, cwd: Path | None = None, timeout: int = 30
) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(
            ["git", "-c", "core.hooksPath=/dev/null", *args],
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
            env={"PATH": "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin"},
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise ApiError(503, "GIT_UNAVAILABLE", "Git is unavailable or did not respond") from exc


def inspect_repository(path_text: str) -> tuple[Path, str | None, bool]:
    supplied = Path(path_text).expanduser()
    try:
        canonical = supplied.resolve(strict=True)
    except OSError as exc:
        raise ApiError(422, "INVALID_REPOSITORY", "Repository path does not exist") from exc
    if not canonical.is_dir():
        raise ApiError(422, "INVALID_REPOSITORY", "Repository path is not a directory")
    result = _git("rev-parse", "--show-toplevel", cwd=canonical)
    if result.returncode != 0:
        raise ApiError(422, "INVALID_REPOSITORY", "Path is not inside a Git working tree")
    try:
        root = Path(result.stdout.strip()).resolve(strict=True)
    except OSError as exc:
        raise ApiError(422, "INVALID_REPOSITORY", "Git working-tree root is invalid") from exc
    if root != canonical:
        raise ApiError(422, "INVALID_REPOSITORY_ROOT", "Register the Git working-tree root")
    branch_result = _git("branch", "--show-current", cwd=root)
    branch = branch_result.stdout.strip() or None if branch_result.returncode == 0 else None
    status = _git("status", "--porcelain=v1", "--untracked-files=normal", cwd=root)
    if status.returncode != 0:
        raise ApiError(422, "INVALID_REPOSITORY", "Repository status could not be read")
    return root, branch, bool(status.stdout.strip())


def register_repository(db: Session, path_text: str) -> RepositoryRegistration:
    root, branch, dirty = inspect_repository(path_text)
    existing = db.scalar(
        select(RepositoryRegistration).where(RepositoryRegistration.canonical_path == str(root))
    )
    if existing:
        existing.current_branch = branch
        existing.dirty = dirty
        return existing
    repository = RepositoryRegistration(
        canonical_path=str(root),
        display_name=root.name,
        current_branch=branch,
        dirty=dirty,
    )
    db.add(repository)
    db.flush()
    return repository


def approve_repository(db: Session, repository_id: uuid.UUID) -> RepositoryRegistration:
    repository = db.get(RepositoryRegistration, repository_id)
    if repository is None:
        raise ApiError(404, "REPOSITORY_NOT_FOUND", "Repository registration was not found")
    inspect_repository(repository.canonical_path)
    repository.write_approved_at = datetime.now(UTC)
    return repository


def create_isolated_worktree(repository: RepositoryRegistration, session_id: uuid.UUID) -> Path:
    configured_root = get_settings().runtime_worktree_root
    configured_root.mkdir(mode=0o700, parents=True, exist_ok=True)
    root = configured_root.resolve(strict=True)
    if configured_root.is_symlink():
        raise ApiError(403, "WORKSPACE_PERMISSION_DENIED", "Worktree root cannot be a symlink")
    workspace = root / str(session_id)
    if workspace.exists():
        raise ApiError(409, "WORKSPACE_ALREADY_EXISTS", "Coding workspace already exists")
    if not workspace.parent.resolve(strict=True).is_relative_to(root):
        raise ApiError(403, "WORKSPACE_PERMISSION_DENIED", "Coding workspace escaped its root")
    result = _git(
        "-C",
        repository.canonical_path,
        "worktree",
        "add",
        "--detach",
        "--no-checkout",
        str(workspace),
        "HEAD",
        timeout=120,
    )
    if result.returncode != 0:
        raise ApiError(
            409, "WORKTREE_CREATION_FAILED", "Isolated coding worktree could not be created"
        )
    checkout = _git("checkout", "--force", "HEAD", cwd=workspace, timeout=120)
    if checkout.returncode != 0:
        raise ApiError(409, "WORKTREE_CREATION_FAILED", "Isolated worktree checkout failed")
    resolved = workspace.resolve(strict=True)
    if not resolved.is_relative_to(root):
        raise ApiError(403, "WORKSPACE_PERMISSION_DENIED", "Coding workspace escaped its root")
    return resolved


def collect_diff(workspace: Path) -> tuple[str, str]:
    resolved = workspace.resolve(strict=True)
    root = get_settings().runtime_worktree_root.resolve(strict=True)
    if not resolved.is_relative_to(root):
        raise ApiError(403, "WORKSPACE_PERMISSION_DENIED", "Workspace is outside the approved root")

    tracked_diff = _git(
        "diff",
        "HEAD",
        "--no-ext-diff",
        "--binary",
        "--find-renames",
        "--",
        cwd=resolved,
        timeout=60,
    )
    tracked_stat = _git(
        "diff", "HEAD", "--no-ext-diff", "--stat", "--find-renames", "--", cwd=resolved, timeout=60
    )
    tracked_files = _git(
        "diff", "HEAD", "--name-status", "--find-renames", "--", cwd=resolved, timeout=60
    )
    untracked = _git(
        "ls-files", "--others", "--exclude-standard", "-z", "--", cwd=resolved, timeout=60
    )
    if any(
        result.returncode != 0 for result in (tracked_diff, tracked_stat, tracked_files, untracked)
    ):
        raise ApiError(500, "DIFF_COLLECTION_FAILED", "Git diff could not be collected")

    untracked_paths = [path for path in untracked.stdout.split("\0") if path]
    tracked_entries = [line for line in tracked_files.stdout.splitlines() if line]
    if len(tracked_entries) + len(untracked_paths) > MAX_CHANGED_FILES:
        raise ApiError(413, "DIFF_EVIDENCE_TOO_LARGE", "Too many changed files to retain safely")

    diff_parts = [tracked_diff.stdout]
    stat_parts = [tracked_stat.stdout]
    manifest = ["Changed files (ignored files excluded):", *tracked_entries]
    for relative_text in untracked_paths:
        relative = Path(relative_text)
        candidate = resolved / relative
        if candidate.is_symlink():
            raise ApiError(
                422,
                "UNSAFE_UNTRACKED_FILE",
                f"Untracked symlink cannot be retained: {relative_text}",
            )
        try:
            canonical = candidate.resolve(strict=True)
        except OSError as exc:
            raise ApiError(
                422, "UNSAFE_UNTRACKED_FILE", f"Untracked file is unavailable: {relative_text}"
            ) from exc
        if not canonical.is_relative_to(resolved) or not canonical.is_file():
            raise ApiError(
                422,
                "UNSAFE_UNTRACKED_FILE",
                f"Untracked path is not a regular workspace file: {relative_text}",
            )
        if canonical.stat().st_size > MAX_DIFF_FILE_BYTES:
            raise ApiError(
                413,
                "DIFF_EVIDENCE_TOO_LARGE",
                f"Untracked file exceeds the evidence limit: {relative_text}",
            )

        file_diff = _git(
            "diff",
            "--no-index",
            "--no-ext-diff",
            "--binary",
            "--",
            "/dev/null",
            relative_text,
            cwd=resolved,
            timeout=60,
        )
        file_stat = _git(
            "diff",
            "--no-index",
            "--no-ext-diff",
            "--stat",
            "--",
            "/dev/null",
            relative_text,
            cwd=resolved,
            timeout=60,
        )
        if file_diff.returncode not in {0, 1} or file_stat.returncode not in {0, 1}:
            raise ApiError(500, "DIFF_COLLECTION_FAILED", "Untracked file diff failed")
        diff_parts.append(file_diff.stdout)
        stat_parts.append(file_stat.stdout)
        manifest.append(f"A\t{json.dumps(relative_text, ensure_ascii=True)}")

    diff_text = "".join(diff_parts)
    stat_text = "\n".join(manifest) + "\n\n" + "".join(stat_parts)
    if len(diff_text.encode("utf-8")) > MAX_DIFF_TOTAL_BYTES:
        raise ApiError(413, "DIFF_EVIDENCE_TOO_LARGE", "Combined diff exceeds the evidence limit")
    return diff_text, stat_text
