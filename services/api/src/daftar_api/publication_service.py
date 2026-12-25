from __future__ import annotations

import hashlib
import json
import re
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from daftar_api import github_provider as github
from daftar_api.autopilot_service import latest_check
from daftar_api.build_context import approved_build_context
from daftar_api.config import get_settings
from daftar_api.domain import EventType
from daftar_api.errors import ApiError
from daftar_api.events import append_run_event
from daftar_api.github_api import linked_repository
from daftar_api.models import (
    BuildAgentReview,
    BuildPublication,
    Plan,
    Project,
    ProjectRepository,
    Run,
    TeamBuild,
)
from daftar_api.publication_schemas import PublicationPreview, PublicationResponse
from daftar_api.schemas import EventPayload
from daftar_api.task_progress import latest_build, task_progress
from daftar_api.team_build_schemas import PlanTaskProgress


def approval_digest(repository: str, branch: str, title: str, body: str) -> str:
    return hashlib.sha256(
        json.dumps([repository, branch, title, body], ensure_ascii=False).encode()
    ).hexdigest()


def publication_response(db: Session, row: BuildPublication) -> PublicationResponse:
    build = db.get(TeamBuild, row.build_id)
    assert build
    return PublicationResponse(
        id=row.id,
        build_id=row.build_id,
        state=row.state,
        phase=row.phase,
        branch=row.branch,
        title=row.title,
        body=row.body,
        patch_digest=row.patch_digest,
        approval_digest=approval_digest(
            build.repository_name, row.base_branch, row.title, row.body
        ),
        pr_url=f"https://github.com/{build.repository_name}/pull/{row.pr_number}"
        if row.pr_number
        else None,
    )


def publication_event(db: Session, row: BuildPublication, message: str) -> None:
    build = db.get(TeamBuild, row.build_id)
    assert build
    plan = db.get(Plan, build.plan_id)
    assert plan
    append_run_event(
        db,
        plan.run_id,
        EventType.PUBLICATION_UPDATED,
        EventPayload(plan_id=plan.id, build_id=build.id, message=message),
    )


def write_access(db: Session, project: Project, token: str) -> tuple[Any, str]:
    link, prefix = linked_repository(db, project, token)
    for page in range(1, 11):
        data = github.request("/user/installations", token, {"per_page": 100, "page": page})
        rows = data.get("installations", [])
        for item in rows:
            if (
                item.get("id") == link.installation_id
                and item.get("app_id") == get_settings().github_app_id
            ):
                permissions = item.get("permissions") or {}
                if (
                    permissions.get("contents") == "write"
                    and permissions.get("pull_requests") == "write"
                ):
                    return link, prefix
                raise ApiError(
                    409,
                    "GITHUB_PUBLICATION_PERMISSION",
                    "GitHub App needs Contents and Pull requests write access for draft PRs",
                )
        if len(rows) < 100:
            break
    raise ApiError(
        409, "GITHUB_PUBLICATION_PERMISSION", "Reconnect the selected GitHub App installation"
    )


def require_task_acceptance(db: Session, build: TeamBuild) -> None:
    plan = db.get(Plan, build.plan_id)
    assert plan is not None
    check = latest_check(db, build.id)
    review = (
        db.scalar(select(BuildAgentReview).where(BuildAgentReview.verification_id == check.id))
        if check
        else None
    )
    if (
        not review
        or review.state != "COMPLETED"
        or not review.assessment
        or review.assessment.get("verdict") != "PASS"
        or review.patch_digest != hashlib.sha256(build.patch.encode()).hexdigest()
    ):
        raise ApiError(
            409,
            "PUBLICATION_AGENT_REVIEW_REQUIRED",
            "Independent reviewer approval is required before creating a draft PR",
        )
    progress = task_progress(db, plan)
    ordinals = {task.id: task.ordinal for task in plan.tasks}
    pending = [
        (ordinals[task.task_id], criterion.index + 1)
        for task in progress.tasks
        for criterion in task.criteria
        if criterion.status not in {"VERIFIED", "REVIEWED"}
    ]
    if pending or not any(task.criteria for task in progress.tasks):
        message = "This plan has no acceptance criteria to review."
        if pending:
            ordinal, number = pending[0]
            message = (
                f"Review all task criteria before creating a draft PR. {len(pending)} pending. "
                f"Start with task {ordinal}, criterion {number}."
            )
        raise ApiError(409, "PUBLICATION_REVIEW_REQUIRED", message)


def review_guide(build: TeamBuild, progress: PlanTaskProgress) -> str:
    """Group references to retained files without exporting private task or review text."""
    criteria = [c for task in progress.tasks for c in task.criteria]
    rows = []
    for change in build.changes:
        path = change["path"]
        linked = [c for c in criteria if path in c.files]
        human = sum(c.status == "VERIFIED" for c in linked)
        agent = sum(c.status == "REVIEWED" for c in linked)
        pending = len(linked) - human - agent
        detail = (
            f"{pending} pending, {agent} agent-reviewed, {human} owner-verified"
            if linked
            else "No linked criterion. Check scope."
        )
        # Keep filenames literal in both the plain-text preview and GitHub Markdown.
        fence = "`" * (max(map(len, re.findall(r"`+", path)), default=0) + 1)
        rows.append((bool(linked), -pending, -agent, f"- {fence} {path} {fence} — {detail}"))
    return "Changed files by linked criteria (counts can overlap)\n" + "\n".join(
        row[-1] for row in sorted(rows)
    )


def preview(db: Session, build: TeamBuild, user_id: uuid.UUID) -> PublicationPreview:
    approved_build_context(db, build.plan_id, "Review this patch for publication")
    current = latest_build(db, build.plan_id)
    if not current or current.id != build.id:
        raise ApiError(
            409, "PUBLICATION_SUPERSEDED", "Review the current mission patch before publication"
        )
    if build.state != "REVIEW" or not build.base_commit or not build.patch:
        raise ApiError(409, "PUBLICATION_NOT_READY", "A retained patch is required")
    check = latest_check(db, build.id)
    digest = hashlib.sha256(build.patch.encode()).hexdigest()
    if not check or check.state != "PASSED" or check.patch_digest != digest:
        raise ApiError(
            409, "PUBLICATION_CHECKS_REQUIRED", "This exact patch must pass isolated checks first"
        )
    project = db.get(Project, build.project_id)
    plan = db.get(Plan, build.plan_id)
    assert project and plan
    link = db.get(ProjectRepository, project.id)
    if not link or (link.repository_id, link.full_name) != (
        build.repository_id,
        build.repository_name,
    ):
        raise ApiError(409, "REPOSITORY_CHANGED", "The linked repository changed")
    progress = task_progress(db, plan)
    total = sum(len(task.criteria) for task in progress.tasks)
    verified = sum(c.status == "VERIFIED" for task in progress.tasks for c in task.criteria)
    agent_reviewed = sum(c.status == "REVIEWED" for task in progress.tasks for c in task.criteria)
    checks = ", ".join(str(c["label"]) for c in check.checks)
    run = db.get(Run, plan.run_id)
    assert run
    title = (run.title or project.name)[:120]
    review = db.scalar(select(BuildAgentReview).where(BuildAgentReview.verification_id == check.id))
    reviewed = bool(
        review
        and review.state == "COMPLETED"
        and review.patch_digest == digest
        and review.assessment
        and review.assessment.get("verdict") == "PASS"
    )
    summary = (
        str(review.assessment.get("summary", ""))
        if reviewed and review and review.assessment
        else build.summary or ""
    )
    report_label = "Independent review" if reviewed else "Source proposal before verification"
    body = (
        f"{report_label}:\n{summary[:3000]}\n\n"
        f"{review_guide(build, progress)}\n\n"
        f"Mission: `{plan.run_id}`\nPlan: `{plan.id}`\n"
        f"Base: `{build.base_commit}`\nPatch SHA-256: `{digest}`\n\n"
        f"Isolated checks passed: {checks}.\n"
        f"Human acceptance: {verified}/{total} criteria verified.\n"
        f"Agent review: {agent_reviewed}/{total} criteria supported by source "
        "and check evidence.\n\n"
        "Draft for review. Passing scripts and isolated root-route screenshots do not establish "
        "all product acceptance criteria. Daftar does not merge or directly deploy this PR. "
        "Existing repository CI and preview deployments may run when the branch or PR is created."
    )
    return PublicationPreview(
        repository=build.repository_name,
        base_commit=build.base_commit,
        base_branch=link.default_branch,
        branch=f"daftar/mission-{build.id}",
        title=title,
        body=body,
        patch_digest=digest,
        approval_digest=approval_digest(build.repository_name, link.default_branch, title, body),
        verification_id=check.id,
    )
