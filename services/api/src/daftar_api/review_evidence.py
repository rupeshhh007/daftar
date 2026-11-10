"""Validate model review evidence against the exact approved tasks and actual check records."""

from __future__ import annotations

import hashlib

from pydantic import ValidationError

from daftar_api.browser_checks import BrowserProbeRequest, BrowserProbeResult
from daftar_api.errors import ApiError
from daftar_api.models import Plan, TeamBuild, TeamVerification
from daftar_api.review_schemas import ReviewAssessment
from daftar_api.team_build_schemas import TaskProposal


def validate_review_evidence(
    result: ReviewAssessment, plan: Plan, build: TeamBuild, check: TeamVerification
) -> None:
    expected = {(task.id, i) for task in plan.tasks for i in range(len(task.acceptance_criteria))}
    actual = [(criterion.task_id, criterion.index) for criterion in result.criteria]
    if len(actual) != len(expected) or set(actual) != expected:
        raise ApiError(422, "REVIEW_TASK_COVERAGE", "Review must account for every task criterion")
    changed = {str(change["path"]) for change in build.changes}
    inspected = {
        str(item["path"])
        for item in build.source_inspections
        if isinstance(item.get("content"), str)
        and item.get("commit") == build.base_commit
        and item.get("sha256") == hashlib.sha256(item["content"].encode()).hexdigest()
    }
    passed = {str(item["label"]) for item in check.checks if item.get("exit_code") == 0}
    try:
        requests = {
            (task.task_id, criterion.index): [
                BrowserProbeRequest(
                    **probe.model_dump(),
                    id=f"{task.task_id}:{criterion.index}:{index}",
                    task_id=task.task_id,
                    criterion_index=criterion.index,
                )
                for index, probe in enumerate(criterion.browser_checks)
            ]
            for raw in build.task_results or []
            for task in [TaskProposal.model_validate(raw)]
            for criterion in task.criteria
        }
        observations = [
            BrowserProbeResult.model_validate(raw)
            for item in check.checks
            if item.get("label") == "browser" and item.get("exit_code") == 0
            for raw in item.get("browser_results", [])
        ]
    except (ValidationError, TypeError):
        raise ApiError(422, "REVIEW_INVALID_EVIDENCE", "Browser evidence is invalid") from None
    for criterion in result.criteria:
        if (
            len(set(criterion.files)) != len(criterion.files)
            or len(set(criterion.checks)) != len(criterion.checks)
            or not set(criterion.files).issubset(changed | inspected)
            or not set(criterion.checks).issubset(passed)
            or (criterion.status == "SUPPORTED" and not (criterion.files and criterion.checks))
        ):
            raise ApiError(
                422,
                "REVIEW_INVALID_EVIDENCE",
                "Review evidence must cite actual source and passed checks",
            )
        probes = requests.get((criterion.task_id, criterion.index), [])
        if (
            criterion.status == "SUPPORTED"
            and probes
            and (
                "browser" not in criterion.checks
                or any(
                    sum(
                        observation.status == "PASSED"
                        and BrowserProbeRequest.model_validate(
                            observation.model_dump(include=set(BrowserProbeRequest.model_fields))
                        )
                        == probe
                        and (
                            probe.kind != "keyboard"
                            or (observation.forward_tabs > 0 and observation.reverse_tabs > 0)
                        )
                        for observation in observations
                    )
                    != 1
                    for probe in probes
                )
            )
        ):
            raise ApiError(
                422,
                "REVIEW_BROWSER_EVIDENCE",
                "Proposed browser probes require matching passed results",
            )
    if result.verdict == "PASS" and any(c.status != "SUPPORTED" for c in result.criteria):
        raise ApiError(422, "REVIEW_INCOMPLETE", "Unresolved criteria cannot pass review")
