from __future__ import annotations

import uuid
from typing import Any

import pytest
from daftar_api.db import SessionLocal
from daftar_api.models import PlanTask, ProjectParticipant
from sqlalchemy.exc import IntegrityError
from test_github import github_team as github_team
from test_task_collaboration import ids
from test_team import team_clients as team_clients
from test_team_builds import build_team as build_team
from test_team_builds import task_fixture


def test_project_creator_joins_and_members_can_only_join_or_leave_themselves(
    github_team: tuple[Any, ...],
) -> None:
    owner, member, outsider, wid, pid, _ = github_team
    owner_id, member_id = ids(github_team)
    base = f"/api/v1/projects/{pid}/team"
    initial = owner.get(base)
    assert initial.status_code == 200 and initial.headers["cache-control"] == "no-store"
    assert [row["id"] for row in initial.json()["members"]] == [owner_id]
    assert [row["id"] for row in initial.json()["available"]] == [member_id]
    assert outsider.get(base).status_code == 404
    assert member.put(base + "/" + owner_id).status_code == 403
    assert member.delete(base + "/" + owner_id).status_code == 403
    assert owner.put(base + "/" + str(uuid.uuid4())).status_code == 422
    joined = member.put(base + "/" + member_id)
    assert joined.status_code == 200 and len(joined.json()["members"]) == 2
    assert member.put(base + "/" + member_id).json() == joined.json()
    assert member.delete(base + "/" + member_id).status_code == 200
    assert member.delete(base + "/" + member_id).status_code == 200
    assert len(owner.get(f"/api/v1/workspaces/{wid}").json()["members"]) == 2
    assert owner.put(base + "/" + member_id, headers={"X-Daftar-CSRF": "wrong"}).status_code == 403


def test_claiming_tasks_enrolls_teammates_and_project_leave_releases_tasks(
    build_team: tuple[Any, ...],
) -> None:
    owner, member, _, _, pid, _, plan = build_team
    _, member_id = ids(build_team)
    task = str(task_fixture(build_team))
    base = f"/api/v1/projects/{pid}/team"
    assigned = member.post(
        f"/api/v1/tasks/{task}/assignment",
        json={
            "assigned_user_id": member_id,
            "expected_revision": 0,
        },
    )
    assert assigned.status_code == 200
    assert member_id in {m["id"] for m in member.get(base).json()["members"]}
    assert member.delete(base + "/" + member_id).status_code == 200
    current = member.get(f"/api/v1/plans/{plan}/collaboration").json()["assignments"][0]
    assert current["assigned_user_id"] is None and current["revision"] == 2
    # Leaving a project is not leaving the workspace or losing discussion access.
    assert member.get(f"/api/v1/tasks/{task}/comments").status_code == 200
    assert owner.put(base + "/" + member_id).status_code == 200
    assert (
        owner.delete(f"/api/v1/workspaces/{build_team[3]}/members/{member_id}").status_code == 204
    )
    with SessionLocal() as db:
        assert db.get(ProjectParticipant, (uuid.UUID(pid), uuid.UUID(member_id))) is None
        row = db.get(PlanTask, uuid.UUID(task))
        assert row is not None and row.assigned_user_id is None


def test_database_rejects_a_project_participant_from_another_workspace(
    github_team: tuple[Any, ...],
) -> None:
    owner, _, _, _, pid, _ = github_team
    owner_id, _ = ids(github_team)
    second = owner.post("/api/v1/workspaces", json={"name": "Other project team"})
    assert second.status_code == 201
    with pytest.raises(IntegrityError), SessionLocal() as db, db.begin():
        db.add(
            ProjectParticipant(
                project_id=uuid.UUID(pid),
                user_id=uuid.UUID(owner_id),
                workspace_id=uuid.UUID(second.json()["id"]),
            )
        )
        db.flush()


@pytest.mark.parametrize("method", ["put", "delete"])
def test_removed_members_cannot_complete_a_racing_project_team_write(
    github_team: tuple[Any, ...],
    monkeypatch: pytest.MonkeyPatch,
    method: str,
) -> None:
    from daftar_api import project_team
    from daftar_api.github_api import project_access
    from daftar_api.models import WorkspaceMember

    _, member, _, wid, pid, _ = github_team
    _, member_id = ids(github_team)
    original = project_access

    def revoke(db: Any, project_id: Any, actor: Any, *, owner: bool = False) -> Any:
        project = original(db, project_id, actor, owner=owner)
        with SessionLocal() as other, other.begin():
            current = other.get(WorkspaceMember, (uuid.UUID(wid), uuid.UUID(member_id)))
            assert current is not None
            other.delete(current)
        return project

    monkeypatch.setattr(project_team, "project_access", revoke)
    response = getattr(member, method)(f"/api/v1/projects/{pid}/team/{member_id}")
    assert response.status_code == 404
