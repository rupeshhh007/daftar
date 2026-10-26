from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from daftar_api.errors import ApiError
from daftar_api.models import Plan, TaskCriterionReview, TeamBuild
from daftar_api.team_build_schemas import (
    CriterionProgress,
    PlanTaskProgress,
    TaskProgress,
    TaskProposal,
)


def validate_task_results(
    plan: Plan, results: list[TaskProposal], changed_paths: set[str]
) -> list[dict[str, object]]:
    expected = {task.id: task for task in plan.tasks}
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
                422, "BUILD_TASK_COVERAGE", "The proposal omitted an acceptance criterion"
            )
        for criterion in result.criteria:
            if (
                len(set(criterion.files)) != len(criterion.files)
                or not set(criterion.files).issubset(changed_paths)
                or (criterion.status == "PROPOSED" and not criterion.files)
                or (criterion.status == "NOT_ADDRESSED" and criterion.files)
            ):
                raise ApiError(
                    422, "BUILD_TASK_EVIDENCE", "Task evidence must reference actual changed files"
                )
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
    tasks = []
    for task in plan.tasks:
        proposal = proposals.get(task.id)
        criteria = []
        proposed = {item.index: item for item in proposal.criteria} if proposal else {}
        for index in range(len(task.acceptance_criteria)):
            item = proposed.get(index)
            review = reviews.get((task.id, index))
            criteria.append(
                CriterionProgress(
                    index=index,
                    status="VERIFIED"
                    if review and review.verified
                    else item.status
                    if item
                    else "UNASSESSED",
                    files=item.files if item else [],
                    note=item.note if item else None,
                    evidence=review.evidence if review else None,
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
