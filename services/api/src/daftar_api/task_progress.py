from __future__ import annotations

import hashlib
import uuid

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from daftar_api.autopilot_service import latest_check
from daftar_api.browser_checks import MAX_BROWSER_PROBES
from daftar_api.errors import ApiError
from daftar_api.models import BuildAgentReview, Plan, TaskCriterionReview, TeamBuild
from daftar_api.review_evidence import validate_review_evidence
from daftar_api.review_schemas import ReviewAssessment
from daftar_api.team_build_schemas import (
    CriterionProgress,
    PlanTaskProgress,
    TaskProgress,
    TaskProposal,
)


def validate_task_results(
    plan: Plan,
    results: list[TaskProposal],
    changed_paths: set[str],
    *,
    task_ids: set[uuid.UUID] | None = None,
) -> list[dict[str, object]]:
    expected = {task.id: task for task in plan.tasks if task_ids is None or task.id in task_ids}
    if len(results) != len(expected) or {result.task_id for result in results} != set(expected):
        raise ApiError(
            422, "BUILD_TASK_COVERAGE", "The proposal must account for every approved task"
        )
    for result in results:
        task = expected[result.task_id]
        if len(result.criteria) != len(task.acceptance_criteria) or {
            item.index for item in result.criteria
        } != set(range(len(task.acceptance_criteria))):
            raise ApiError(
                422,
                "BUILD_TASK_COVERAGE",
                f"Task {task.ordinal} requires criterion indices "
                f"{list(range(len(task.acceptance_criteria)))}; "
                f"received {[item.index for item in result.criteria]}",
            )
        for criterion in result.criteria:
            if (
                len(set(criterion.files)) != len(criterion.files)
                or not set(criterion.files).issubset(changed_paths)
                or (criterion.status == "PROPOSED" and not criterion.files)
                or (criterion.status == "NOT_ADDRESSED" and criterion.files)
                or (criterion.status == "PROPOSED" and criterion.blocker is not None)
            ):
                raise ApiError(
                    422, "BUILD_TASK_EVIDENCE", "Task evidence must reference actual changed files"
                )
    if sum(len(c.browser_checks) for r in results for c in r.criteria) > MAX_BROWSER_PROBES:
        raise ApiError(422, "BUILD_BROWSER_BUDGET", "The proposal exceeds 16 browser probes")
    return [result.model_dump(mode="json") for result in results]


def latest_build(db: Session, plan_id: uuid.UUID) -> TeamBuild | None:
    return db.scalar(
        select(TeamBuild)
        .where(TeamBuild.plan_id == plan_id)
        .order_by(TeamBuild.created_at.desc(), TeamBuild.id.desc())
        .limit(1)
    )


def task_progress(db: Session, plan: Plan) -> PlanTaskProgress:
    build = latest_build(db, plan.id)
    proposals = {
        result.task_id: result
        for result in (
            TaskProposal.model_validate(row) for row in (build.task_results if build else [])
        )
    }
    reviews = (
        {
            (row.task_id, row.criterion_index): row
            for row in db.scalars(
                select(TaskCriterionReview).where(TaskCriterionReview.build_id == build.id)
            ).all()
        }
        if build
        else {}
    )
    agent_criteria = {}
    agent_review_id = None
    if build:
        check = latest_check(db, build.id)
        agent_review = (
            db.scalar(select(BuildAgentReview).where(BuildAgentReview.verification_id == check.id))
            if check
            else None
        )
        if (
            check
            and check.state == "PASSED"
            and agent_review
            and agent_review.state == "COMPLETED"
            and agent_review.assessment
            and agent_review.patch_digest
            == check.patch_digest
            == hashlib.sha256(build.patch.encode()).hexdigest()
        ):
            try:
                assessment = ReviewAssessment.model_validate(agent_review.assessment)
                validate_review_evidence(assessment, plan, build, check)
                agent_criteria = {
                    (item.task_id, item.index): item
                    for item in assessment.criteria
                    if item.status == "SUPPORTED"
                }
                agent_review_id = agent_review.id
            except (ApiError, ValidationError):
                pass
    tasks = []
    for task in plan.tasks:
        proposal = proposals.get(task.id)
        criteria = []
        proposed = {item.index: item for item in proposal.criteria} if proposal else {}
        for index in range(len(task.acceptance_criteria)):
            item = proposed.get(index)
            review = reviews.get((task.id, index))
            agent_item = agent_criteria.get((task.id, index)) if not review else None
            criteria.append(
                CriterionProgress(
                    index=index,
                    status="VERIFIED"
                    if review and review.verified
                    else "REVIEWED"
                    if agent_item
                    else item.status
                    if item
                    else "UNASSESSED",
                    files=agent_item.files if agent_item else item.files if item else [],
                    note=item.note if item and not agent_item else None,
                    blocker=item.blocker
                    if item and not agent_item and not (review and review.verified)
                    else None,
                    evidence=review.evidence
                    if review
                    else agent_item.evidence
                    if agent_item
                    else None,
                    agent_review_id=agent_review_id if agent_item else None,
                    reviewed_by=review.reviewed_by if review else None,
                    reviewed_at=review.updated_at if review else None,
                    revision=review.revision if review else 0,
                )
            )
        tasks.append(TaskProgress(task_id=task.id, criteria=criteria))
    return PlanTaskProgress(
        plan_id=plan.id,
        build_id=build.id if build else None,
        build_state=build.state if build else None,
        tasks=tasks,
    )
