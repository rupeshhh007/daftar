from __future__ import annotations

import hashlib
import re
import threading
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import quote

from daftar_api import github_provider as github
from daftar_api.autopilot_service import latest_check
from daftar_api.build_context import approved_build_context
from daftar_api.db import SessionLocal
from daftar_api.errors import ApiError
from daftar_api.models import (
    BuildPublication,
    GitHubConnection,
    Project,
    ProjectRepository,
    TeamBuild,
)
from daftar_api.publication_service import publication_event, require_task_acceptance, write_access
from daftar_api.task_progress import latest_build
from daftar_api.team_access import require_member
from daftar_api.team_build_schemas import safe_build_path
from sqlalchemy import select

from daftar_worker.team_build_worker import check_source_credentials, patch_for

HEARTBEAT_SECONDS = 5.0


def sha(value: Any) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"[a-f0-9]{40}", value):
        raise ApiError(502, "GITHUB_OBJECT_INVALID", "GitHub returned an invalid object identity")
    return value


class PublicationWorker:
    def __init__(self, workspace_id: uuid.UUID, presence: Callable[[], None] | None = None) -> None:
        self.workspace_id = workspace_id
        self.presence = presence
        self.cancelled = threading.Event()

    def guard(
        self, identity: uuid.UUID, lease: uuid.UUID, **updates: Any
    ) -> tuple[BuildPublication, TeamBuild, GitHubConnection]:
        if self.cancelled.is_set():
            raise ApiError(
                409,
                "PUBLICATION_STOPPED",
                "Publication heartbeat stopped; resume to reconcile GitHub",
            )
        with SessionLocal() as db, db.begin():
            row = db.get(BuildPublication, identity, with_for_update=True)
            if row is None or row.state != "RUNNING" or row.lease_token != lease:
                raise ApiError(409, "PUBLICATION_STOPPED", "Publication is no longer active")
            build = db.get(TeamBuild, row.build_id)
            assert build
            project = db.get(Project, build.project_id)
            assert project
            if project.workspace_id != self.workspace_id:
                raise ApiError(404, "PUBLICATION_NOT_FOUND", "Publication was not found")
            require_member(db, project.workspace_id, row.requested_by, owner=True)
            approved_build_context(db, build.plan_id, "Publish the approved immutable patch")
            require_task_acceptance(db, build)
            current = latest_build(db, build.plan_id)
            if not current or current.id != build.id:
                raise ApiError(
                    409, "PUBLICATION_SUPERSEDED", "A newer patch superseded this approval"
                )
            check = latest_check(db, build.id)
            if (
                not check
                or check.id != row.verification_id
                or check.state != "PASSED"
                or check.patch_digest != row.patch_digest
            ):
                raise ApiError(
                    409, "PUBLICATION_CHECK_CHANGED", "The approved check evidence changed"
                )
            if (
                build.state != "REVIEW"
                or hashlib.sha256(build.patch.encode()).hexdigest() != row.patch_digest
                or patch_for(build.changes) != build.patch
            ):
                raise ApiError(409, "PUBLICATION_PATCH_CHANGED", "The approved patch changed")
            connection = db.get(GitHubConnection, project.workspace_id)
            if connection is None:
                raise ApiError(409, "GITHUB_NOT_CONNECTED", "GitHub was disconnected")
            link = db.get(ProjectRepository, project.id)
            if (
                not link
                or (link.repository_id, link.full_name, link.installation_id)
                != (build.repository_id, build.repository_name, row.installation_id)
                or connection.github_user_id != row.github_user_id
            ):
                raise ApiError(
                    409, "REPOSITORY_CHANGED", "Repository sharing or GitHub connection changed"
                )
            # Source and credential bounds are enforced again before a publication write.
            if not 1 <= len(build.changes) <= 10 or len(build.patch.encode()) > 600_000:
                raise ApiError(409, "PUBLICATION_PATCH_INVALID", "Patch exceeds publication limits")
            for change in build.changes:
                safe_build_path(str(change["path"]))
                if change["after"] is not None:
                    check_source_credentials(str(change["after"]))
            previous_phase = row.phase
            row.lease_until = datetime.now(UTC) + timedelta(seconds=60)
            for name, value in updates.items():
                setattr(row, name, value)
            if row.phase != previous_phase or row.state == "PUBLISHED":
                publication_event(db, row, row.phase)
            return row, build, connection

    def run_once(self) -> bool:
        with SessionLocal() as db, db.begin():
            expired = db.scalars(
                select(BuildPublication)
                .join(TeamBuild)
                .join(Project)
                .where(
                    Project.workspace_id == self.workspace_id,
                    BuildPublication.state == "RUNNING",
                    BuildPublication.lease_until < datetime.now(UTC),
                )
                .with_for_update(of=BuildPublication, skip_locked=True)
            ).all()
            for interrupted in expired:
                interrupted.state, interrupted.phase = (
                    "NEEDS_INPUT",
                    "Worker interrupted; resume to reconcile GitHub",
                )
                interrupted.lease_token, interrupted.lease_until = None, None
                publication_event(db, interrupted, interrupted.phase)
            row = db.scalar(
                select(BuildPublication)
                .join(TeamBuild)
                .join(Project)
                .where(
                    Project.workspace_id == self.workspace_id, BuildPublication.state == "QUEUED"
                )
                .order_by(BuildPublication.created_at)
                .with_for_update(of=BuildPublication, skip_locked=True)
                .limit(1)
            )
            if row is None:
                return False
            identity, lease = row.id, uuid.uuid4()
            row.state, row.phase, row.lease_token = "RUNNING", "Checking GitHub access", lease
            row.lease_until = datetime.now(UTC) + timedelta(seconds=60)
            publication_event(db, row, row.phase)
        self.cancelled.clear()
        finished = threading.Event()

        def heartbeat() -> None:
            while not finished.wait(HEARTBEAT_SECONDS):
                try:
                    self.guard(identity, lease)
                    if self.presence:
                        self.presence()
                except Exception:
                    self.cancelled.set()
                    return

        thread = threading.Thread(target=heartbeat, daemon=True)
        thread.start()
        try:
            row, build, connection = self.guard(identity, lease)
            token = github.workspace_token(self.workspace_id)
            with SessionLocal() as db:
                project = db.get(Project, build.project_id)
                assert project
                link, prefix = write_access(db, project, token)
                if (link.repository_id, link.full_name) != (
                    build.repository_id,
                    build.repository_name,
                ):
                    raise ApiError(409, "REPOSITORY_CHANGED", "The project repository changed")
            base = github.request(prefix + "/branches/" + quote(row.base_branch, safe=""), token)
            if base.get("commit", {}).get("sha") != build.base_commit:
                raise ApiError(
                    409,
                    "PUBLICATION_BASE_MOVED",
                    "The base branch moved. Generate and check a new patch before publishing",
                )
            # Construct the new tree against the immutable base, preserving executable modes.
            commit = github.request(prefix + "/git/commits/" + sha(build.base_commit), token)
            tree_sha = sha(commit.get("tree", {}).get("sha"))
            tree = github.request(prefix + "/git/trees/" + tree_sha, token, {"recursive": "1"})
            if tree.get("truncated") is not False:
                raise ApiError(409, "PUBLICATION_TREE_LIMIT", "The full base tree is required")
            entries = {entry["path"]: entry for entry in tree.get("tree", [])}
            changes = []
            for change in build.changes:
                path = str(change["path"])
                old = entries.get(path)
                before = change["before"]
                if before is not None:
                    raw = str(before).encode()
                    expected = hashlib.sha1(
                        b"blob " + str(len(raw)).encode() + b"\0" + raw
                    ).hexdigest()
                    if (
                        not old
                        or old.get("type") != "blob"
                        or old.get("mode") not in {"100644", "100755"}
                        or old.get("sha") != expected
                    ):
                        raise ApiError(
                            409,
                            "PUBLICATION_SOURCE_CHANGED",
                            "Patch before-text differs from its base commit",
                        )
                elif old is not None:
                    raise ApiError(
                        409,
                        "PUBLICATION_SOURCE_CHANGED",
                        "An added path already exists at the base commit",
                    )
                for index in range(1, len(path.split("/"))):
                    parent = entries.get("/".join(path.split("/")[:index]))
                    if parent and parent.get("type") != "tree":
                        raise ApiError(
                            409,
                            "PUBLICATION_PATH_INVALID",
                            "A parent source path is not a directory",
                        )
                changes.append(
                    {
                        "path": path,
                        "mode": old["mode"] if old else "100644",
                        "type": "blob",
                        **(
                            {"content": change["after"]}
                            if change["after"] is not None
                            else {"sha": None}
                        ),
                    }
                )
            if not row.commit_sha:
                self.guard(identity, lease, phase="Preparing immutable Git objects")
                created_tree = github.write(
                    prefix + "/git/trees", token, {"base_tree": tree_sha, "tree": changes}
                )
                self.guard(identity, lease)
                author = {
                    "name": connection.login,
                    "email": f"{connection.github_user_id}+{connection.login}"
                    "@users.noreply.github.com",
                    "date": row.created_at.isoformat(),
                }
                created = github.write(
                    prefix + "/git/commits",
                    token,
                    {
                        "message": row.title,
                        "tree": sha(created_tree.get("sha")),
                        "parents": [build.base_commit],
                        "author": author,
                        "committer": author,
                    },
                )
                row, _, _ = self.guard(identity, lease, commit_sha=sha(created.get("sha")))
            self.guard(identity, lease, phase="Reconciling the dedicated branch")
            refs = github.request(
                prefix + "/git/matching-refs/heads/" + quote(row.branch, safe=""), token
            )
            exact = next(
                (ref for ref in refs if ref.get("ref") == "refs/heads/" + row.branch), None
            )
            if exact and exact.get("object", {}).get("sha") != row.commit_sha:
                raise ApiError(
                    409,
                    "PUBLICATION_BRANCH_CHANGED",
                    "The dedicated branch was changed externally; it will not be overwritten",
                )
            if exact is None:
                self.guard(identity, lease)
                github.write(
                    prefix + "/git/refs",
                    token,
                    {"ref": "refs/heads/" + row.branch, "sha": row.commit_sha},
                )
            self.guard(identity, lease, phase="Reconciling the draft PR")
            prs = github.request(
                prefix + "/pulls",
                token,
                {
                    "state": "all",
                    "head": build.repository_name.split("/")[0] + ":" + row.branch,
                    "base": row.base_branch,
                    "per_page": 100,
                },
            )
            matches = [
                pr
                for pr in prs
                if pr.get("head", {}).get("ref") == row.branch
                and pr.get("base", {}).get("ref") == row.base_branch
            ]
            if len(matches) > 1:
                raise ApiError(
                    409, "PUBLICATION_PR_CONFLICT", "Multiple PRs reference the dedicated branch"
                )
            if matches:
                pr = matches[0]
            else:
                self.guard(identity, lease)
                pr = github.write(
                    prefix + "/pulls",
                    token,
                    {
                        "title": row.title,
                        "body": row.body,
                        "head": row.branch,
                        "base": row.base_branch,
                        "draft": True,
                        "maintainer_can_modify": False,
                    },
                )
            if pr.get("head", {}).get("sha") != row.commit_sha or type(pr.get("number")) is not int:
                raise ApiError(
                    409, "PUBLICATION_PR_CHANGED", "The PR no longer matches the approved commit"
                )
            self.guard(
                identity,
                lease,
                pr_number=pr["number"],
                state="PUBLISHED",
                phase="Draft PR created",
                lease_token=None,
                lease_until=None,
            )
        except Exception as error:
            message = (
                error.message
                if isinstance(error, ApiError)
                else "Publication stopped. Resume to reconcile GitHub; "
                "no merge or deployment was attempted"
            )
            with SessionLocal() as db, db.begin():
                stored = db.get(BuildPublication, identity, with_for_update=True)
                if stored and stored.state == "RUNNING" and stored.lease_token == lease:
                    stored.state, stored.phase = "NEEDS_INPUT", message[:500]
                    stored.lease_token, stored.lease_until = None, None
                    publication_event(db, stored, stored.phase)
        finally:
            finished.set()
            thread.join(timeout=6)
        return True
