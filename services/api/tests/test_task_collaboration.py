from __future__ import annotations

import uuid
from typing import Any

from daftar_api.db import SessionLocal
from daftar_api.models import Plan, PlanTask, RunEvent, User
from sqlalchemy import select
from test_github import github_team as github_team
from test_team import team_clients as team_clients
from test_team_builds import build_team as build_team
from test_team_builds import task_fixture


def ids(team: tuple[Any, ...]) -> tuple[str, str]:
    with SessionLocal() as db:
        users = {user.email: str(user.id) for user in db.scalars(select(User)).all()}
    return users[team[0].get("/api/v1/auth/session").json()["user"]["email"]], users[
        team[1].get("/api/v1/auth/session").json()["user"]["email"]
    ]


def test_assignments_are_scoped_revisioned_and_cleared_on_member_removal(
    build_team: tuple[Any, ...],
) -> None:
    owner, member, outsider, wid, _, _, plan_id = build_team
    task_id = str(task_fixture(build_team))
    owner_id, member_id = ids(build_team)
    url = f"/api/v1/tasks/{task_id}/assignment"
    assert (
        outsider.post(url, json={"assigned_user_id": member_id, "expected_revision": 0}).status_code
        == 404
    )
    claimed = member.post(url, json={"assigned_user_id": member_id, "expected_revision": 0})
    assert claimed.status_code == 200 and claimed.json()["revision"] == 1
    assert (
        member.post(url, json={"assigned_user_id": owner_id, "expected_revision": 1}).status_code
        == 403
    )
    assert (
        owner.post(url, json={"assigned_user_id": owner_id, "expected_revision": 0}).status_code
        == 409
    )
    replay = member.post(url, json={"assigned_user_id": member_id, "expected_revision": 0})
    assert replay.json()["revision"] == 1
    detail = member.get(f"/api/v1/plans/{plan_id}/collaboration").json()
    assert len(detail["members"]) == 2 and detail["assignments"][0]["assigned_user_id"] == member_id
    assert owner.delete(f"/api/v1/workspaces/{wid}/members/{member_id}").status_code == 204
    current = owner.get(f"/api/v1/plans/{plan_id}/collaboration").json()["assignments"][0]
    assert current["assigned_user_id"] is None and current["revision"] == 2
    assert member.get(f"/api/v1/tasks/{task_id}/comments").status_code == 404
    assert (
        owner.post(url, json={"assigned_user_id": member_id, "expected_revision": 2}).status_code
        == 422
    )
    with SessionLocal() as db, db.begin():
        plan = db.get(Plan, uuid.UUID(plan_id))
        assert plan is not None
        db.add(Plan(run_id=plan.run_id, version=2, summary="New plan fixture", structured_spec={}))
    assert (
        owner.post(url, json={"assigned_user_id": owner_id, "expected_revision": 2}).status_code
        == 409
    )


def test_task_comments_are_shared_idempotent_and_do_not_leak_across_workspaces(
    build_team: tuple[Any, ...],
) -> None:
    owner, member, outsider = build_team[:3]
    task_id = str(task_fixture(build_team))
    url = f"/api/v1/tasks/{task_id}/comments"
    payload = {"body": "  Check the mobile layout together  ", "idempotency_key": "comment-fixture"}
    saved = member.post(url, json=payload)
    assert saved.status_code == 200
    assert saved.json()["body"] == "Check the mobile layout together"
    assert member.post(url, json=payload).json()["id"] == saved.json()["id"]
    assert member.post(url, json={**payload, "body": "different"}).status_code == 409
    assert member.post(url, json={**payload, "body": " "}).status_code == 422
    assert outsider.get(url).status_code == 404
    assert outsider.post(url, json=payload).status_code == 404
    result = owner.get(url).json()
    assert [row["id"] for row in result["items"]] == [saved.json()["id"]]
    with SessionLocal() as db:
        task = db.get(PlanTask, uuid.UUID(task_id))
        assert task is not None
        plan = db.get(Plan, task.plan_id)
        assert plan is not None
        assert (
            len(
                db.scalars(
                    select(RunEvent).where(
                        RunEvent.run_id == plan.run_id, RunEvent.event_type == "task.updated"
                    )
                ).all()
            )
            == 1
        )


def test_comments_paginate_without_duplicates_and_reject_other_task_cursors(
    build_team: tuple[Any, ...],
) -> None:
    from datetime import UTC, datetime, timedelta

    from daftar_api.models import TaskComment

    task_id = task_fixture(build_team)
    owner = build_team[0]
    owner_id, _ = ids(build_team)
    with SessionLocal() as db, db.begin():
        for index in range(53):
            db.add(
                TaskComment(
                    task_id=task_id,
                    author_id=uuid.UUID(owner_id),
                    body=str(index),
                    idempotency_key=str(index),
                    created_at=datetime.now(UTC) + timedelta(seconds=index),
                )
            )
    url = f"/api/v1/tasks/{task_id}/comments"
    first = owner.get(url).json()
    assert len(first["items"]) == 50 and first["items"][0]["body"] == "3"
    second = owner.get(url, params={"older_than": first["older_than"]}).json()
    assert [row["body"] for row in second["items"]] == ["0", "1", "2"]
    assert second["older_than"] is None
    assert owner.get(url, params={"older_than": str(uuid.uuid4())}).status_code == 422
    with SessionLocal() as db, db.begin():
        task = db.get(PlanTask, task_id)
        assert task is not None
        other = PlanTask(
            plan_id=task.plan_id,
            ordinal=2,
            title="Other task",
            description="Cursor scope fixture",
            assignee_role=task.assignee_role,
            acceptance_criteria=[],
        )
        db.add(other)
        db.flush()
        other_id = other.id
    assert (
        owner.get(
            f"/api/v1/tasks/{other_id}/comments", params={"older_than": first["items"][0]["id"]}
        ).status_code
        == 422
    )
