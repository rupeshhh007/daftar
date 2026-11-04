from __future__ import annotations

import uuid
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from daftar_api.db import SessionLocal
from daftar_api.models import AuthRateBucket, WorkspaceMessage
from daftar_api.team_access import digest
from fastapi.testclient import TestClient
from test_team import team_clients as team_clients
from test_team import workspace


@pytest.fixture
def chat_team(
    team_clients: tuple[TestClient, TestClient, TestClient],
) -> Generator[tuple[TestClient, TestClient, TestClient, str], None, None]:
    owner, member, outsider = team_clients
    wid = workspace(owner)
    invitation = owner.post(
        f"/api/v1/workspaces/{wid}/invitations", json={"email": "member@example.com"}
    ).json()
    assert (
        member.post("/api/v1/invitations/accept", json={"token": invitation["token"]}).status_code
        == 200
    )
    yield owner, member, outsider, wid


def test_chat_is_member_only_persistent_and_loses_access_on_removal(
    chat_team: tuple[TestClient, TestClient, TestClient, str],
) -> None:
    owner, member, outsider, wid = chat_team
    url = f"/api/v1/workspaces/{wid}/messages"
    assert outsider.get(url).status_code == 404
    assert outsider.post(url, json={"body": "intrusion", "idempotency_key": "x"}).status_code == 404
    saved = member.post(
        url, json={"body": "  Ready for review\nPortfolio is built.  ", "idempotency_key": "ready"}
    )
    assert saved.status_code == 201, saved.text
    assert saved.json()["body"] == "Ready for review\nPortfolio is built."
    assert saved.headers["cache-control"] == "no-store"
    timeline = owner.get(url).json()
    assert timeline["items"] == [saved.json()]
    assert timeline["items"][0]["author_email"] == "member@example.com"
    assert (
        owner.delete(f"/api/v1/workspaces/{wid}/members/{saved.json()['author_id']}").status_code
        == 204
    )
    assert member.get(url).status_code == 404
    assert (
        member.post(url, json={"body": "after removal", "idempotency_key": "removed"}).status_code
        == 404
    )
    assert len(owner.get(url).json()["items"]) == 1


def test_chat_retries_are_idempotent_and_conflicting_bodies_are_rejected(
    chat_team: tuple[TestClient, TestClient, TestClient, str],
) -> None:
    owner, _, _, wid = chat_team
    url = f"/api/v1/workspaces/{wid}/messages"
    body = {"body": "Check the preview", "idempotency_key": "concurrent-fixture"}
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda _: owner.post(url, json=body), range(2)))
    assert sorted(row.status_code for row in responses) == [200, 201]
    assert responses[0].json() == responses[1].json()
    assert owner.post(url, json={**body, "body": "other content"}).status_code == 409
    assert len(owner.get(url).json()["items"]) == 1
    for invalid in (" ", "x" * 4001):
        assert (
            owner.post(url, json={"body": invalid, "idempotency_key": "invalid"}).status_code == 422
        )
    assert (
        owner.post(
            url, json={**body, "idempotency_key": "no-csrf"}, headers={"X-Daftar-CSRF": "wrong"}
        ).status_code
        == 403
    )


def test_chat_backfills_gaps_and_paginates_in_stable_order(
    chat_team: tuple[TestClient, TestClient, TestClient, str],
) -> None:
    owner, _, outsider, wid = chat_team
    url = f"/api/v1/workspaces/{wid}/messages"
    first = owner.post(url, json={"body": "first", "idempotency_key": "first"}).json()
    start = datetime.fromisoformat(first["created_at"].replace("Z", "+00:00"))
    with SessionLocal() as db, db.begin():
        db.add_all(
            [
                WorkspaceMessage(
                    workspace_id=uuid.UUID(wid),
                    author_id=uuid.UUID(first["author_id"]),
                    body=f"Message {i}",
                    idempotency_key=f"seed-{i}",
                    created_at=start + timedelta(seconds=i),
                )
                for i in range(1, 105)
            ]
        )
    latest = owner.get(url).json()
    assert len(latest["items"]) == 50 and latest["items"][-1]["body"] == "Message 104"
    previous = owner.get(url, params={"older_than": latest["older_than"]}).json()
    assert previous["items"][-1]["body"] == "Message 54"
    final = owner.get(url, params={"older_than": previous["older_than"]}).json()
    assert len(final["items"]) == 5 and final["older_than"] is None
    forward = owner.get(url, params={"after": first["id"]}).json()
    assert len(forward["items"]) == 50 and forward["more_after"] is True
    assert forward["items"][0]["body"] == "Message 1"
    next_page = owner.get(url, params={"after": forward["items"][-1]["id"]}).json()
    last_page = owner.get(url, params={"after": next_page["items"][-1]["id"]}).json()
    assert len(last_page["items"]) == 4 and last_page["more_after"] is False
    assert (
        owner.get(url, params={"after": first["id"], "older_than": first["id"]}).status_code == 422
    )
    other_wid = workspace(outsider)
    assert (
        outsider.get(
            f"/api/v1/workspaces/{other_wid}/messages", params={"after": first["id"]}
        ).status_code
        == 422
    )


def test_chat_throttle_does_not_prevent_confirming_an_existing_message(
    chat_team: tuple[TestClient, TestClient, TestClient, str],
) -> None:
    owner, _, _, wid = chat_team
    url = f"/api/v1/workspaces/{wid}/messages"
    body = {"body": "Delivered", "idempotency_key": "delivered"}
    saved = owner.post(url, json=body).json()
    with SessionLocal() as db, db.begin():
        bucket = db.get(AuthRateBucket, digest(f"chat:{wid}:{saved['author_id']}"))
        assert bucket
        bucket.attempts, bucket.expires_at = 60, datetime.now(UTC) + timedelta(minutes=1)
    denied = owner.post(url, json={"body": "too soon", "idempotency_key": "throttled"})
    assert denied.status_code == 429 and int(denied.headers["retry-after"]) > 0
    assert owner.post(url, json=body).status_code == 200
