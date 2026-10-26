from __future__ import annotations

import hashlib
import json
import uuid
from dataclasses import asdict
from datetime import UTC, datetime

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from daftar_api.domain import CodingSessionState, ExecutionRequestState
from daftar_api.errors import ApiError
from daftar_api.executors import ExecutorCapabilities
from daftar_api.models import CodingSession, ExecutionRequest, RepositoryRegistration

ACTIVE_CODING_STATES = {
    CodingSessionState.CREATED.value,
    CodingSessionState.RUNNING.value,
    CodingSessionState.WAITING_FOR_APPROVAL.value,
}


def capability_set_fingerprint(capabilities: list[ExecutorCapabilities]) -> str:
    payload = [asdict(item) for item in sorted(capabilities, key=lambda item: item.provider_id)]
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def recommendation_rows(
    capabilities: list[ExecutorCapabilities],
    *,
    task: str,
    mode: str,
    preferred_provider: str | None,
    write_approved: bool,
) -> tuple[str | None, list[dict[str, object]]]:
    lowered = task.lower()
    frontend_task = any(
        marker in lowered
        for marker in ("frontend", "react", "css", "browser", "ui ", "interface", "visual")
    )
    rows: list[dict[str, object]] = []
    compatible: list[ExecutorCapabilities] = []
    for item in capabilities:
        mode_supported = (
            item.read_only_supported if mode == "read_only" else item.workspace_write_supported
        )
        usable = item.available and mode_supported and (mode != "workspace_write" or write_approved)
        if usable:
            compatible.append(item)
        limitations: list[str] = []
        if item.availability_reason:
            limitations.append(item.availability_reason)
        if not mode_supported:
            limitations.append(f"{mode} mode is not safely supported")
        if mode == "workspace_write" and not write_approved:
            limitations.append("Repository write approval is required from the local CLI")
        if item.human_approvals_supported is False:
            limitations.append("Interactive Daftar tool approvals are not supported")
        reason = (
            "Compatible with the requested mode"
            if usable
            else "Unavailable or incompatible with the requested mode"
        )
        rows.append(
            {
                "provider_id": item.provider_id,
                "compatible": usable,
                "reason": reason,
                "limitations": limitations,
                "repository_authorization_required": mode == "workspace_write"
                and not write_approved,
                "usage_information": item.usage_information,
            }
        )

    chosen: ExecutorCapabilities | None = None
    if preferred_provider:
        chosen = next((item for item in compatible if item.provider_id == preferred_provider), None)
    if chosen is None and frontend_task:
        chosen = next((item for item in compatible if item.provider_id == "antigravity"), None)
    if chosen is None:
        chosen = next((item for item in compatible if item.provider_id == "codex"), None)
    if chosen is None and compatible:
        chosen = compatible[0]
    if chosen:
        for row in rows:
            if row["provider_id"] == chosen.provider_id:
                row["reason"] = (
                    "Preferred compatible provider"
                    if preferred_provider == chosen.provider_id
                    else "Best available deterministic match for this task and mode"
                )
    return chosen.provider_id if chosen else None, rows


def create_execution_request(
    db: Session,
    *,
    repository: RepositoryRegistration,
    task: str,
    mode: str,
    preferred_provider: str | None,
    capabilities: list[ExecutorCapabilities],
    fingerprint_capabilities: list[ExecutorCapabilities] | None = None,
    parent_session_id: uuid.UUID | None = None,
) -> ExecutionRequest:
    recommended, rows = recommendation_rows(
        capabilities,
        task=task,
        mode=mode,
        preferred_provider=preferred_provider,
        write_approved=repository.write_approved_at is not None,
    )
    request = ExecutionRequest(
        repository_id=repository.id,
        task=task,
        mode=mode,
        preferred_provider=preferred_provider,
        recommended_provider=recommended,
        recommendation=rows,
        capability_fingerprint=capability_set_fingerprint(
            fingerprint_capabilities if fingerprint_capabilities is not None else capabilities
        ),
        parent_session_id=parent_session_id,
    )
    db.add(request)
    db.flush()
    return request


def lock_execution_slot(
    db: Session, repository_id: uuid.UUID, *, mode: str
) -> RepositoryRegistration:
    db.execute(text("SELECT pg_advisory_xact_lock(hashtext('daftar-coding-runtime'))"))
    repository = db.scalar(
        select(RepositoryRegistration)
        .where(RepositoryRegistration.id == repository_id)
        .with_for_update()
    )
    if repository is None:
        raise ApiError(404, "REPOSITORY_NOT_FOUND", "Repository was not found")
    if mode == "workspace_write" and repository.write_approved_at is None:
        raise ApiError(
            403,
            "REPOSITORY_WRITE_NOT_APPROVED",
            "Run the local approve-repository command before enabling writes",
        )
    active = db.scalar(
        select(CodingSession.id).where(CodingSession.state.in_(ACTIVE_CODING_STATES)).limit(1)
    )
    if active is not None:
        raise ApiError(
            409,
            "CODING_CONCURRENCY_LIMIT",
            "Only one coding session may run at a time",
        )
    return repository


def confirm_execution_request(
    db: Session,
    *,
    request_id: uuid.UUID,
    provider: ExecutorCapabilities,
    model: str,
    max_duration_seconds: int,
    supplied_fingerprint: str,
    current_fingerprint: str,
    idempotency_key: str,
) -> tuple[ExecutionRequest, CodingSession, bool]:
    request = db.scalar(
        select(ExecutionRequest).where(ExecutionRequest.id == request_id).with_for_update()
    )
    if request is None:
        raise ApiError(404, "EXECUTION_REQUEST_NOT_FOUND", "Execution request was not found")
    confirmed_configuration = {
        "provider_id": provider.provider_id,
        "model": model,
        "mode": request.mode,
        "repository_id": str(request.repository_id),
        "task": request.task,
        "allow_network_tools": False,
        "max_duration_seconds": max_duration_seconds,
        "capability_fingerprint": supplied_fingerprint,
    }
    if request.state == ExecutionRequestState.CONFIRMED.value:
        if (
            request.confirmation_idempotency_key == idempotency_key
            and request.confirmed_configuration == confirmed_configuration
            and request.coding_session_id is not None
        ):
            session = db.get(CodingSession, request.coding_session_id)
            assert session is not None
            return request, session, True
        raise ApiError(409, "CONFIRMATION_ALREADY_USED", "Execution request is already confirmed")
    if request.state != ExecutionRequestState.AWAITING_CONFIRMATION.value:
        raise ApiError(409, "EXECUTION_REQUEST_NOT_CONFIRMABLE", "Execution request is not active")
    if supplied_fingerprint != request.capability_fingerprint:
        raise ApiError(409, "STALE_CONFIRMATION", "Recommendation capabilities have changed")
    if current_fingerprint != request.capability_fingerprint:
        raise ApiError(
            409,
            "STALE_CONFIRMATION",
            "Executor capability state changed; request a new recommendation",
        )
    if not provider.supports(request.mode):
        raise ApiError(409, "PROVIDER_UNAVAILABLE", "Executor is unavailable for this mode")

    lock_execution_slot(db, request.repository_id, mode=request.mode)
    session = CodingSession(
        repository_id=request.repository_id,
        task=request.task,
        model=model,
        mode=request.mode,
        provider_id=provider.provider_id,
        provider_version=provider.known_version,
        max_duration_seconds=max_duration_seconds,
        state=CodingSessionState.CREATED.value,
    )
    db.add(session)
    db.flush()
    request.state = ExecutionRequestState.CONFIRMED.value
    request.confirmation_idempotency_key = idempotency_key
    request.confirmed_provider = provider.provider_id
    request.confirmed_model = model
    request.confirmed_configuration = confirmed_configuration
    request.confirmed_at = datetime.now(UTC)
    request.coding_session_id = session.id
    db.flush()
    return request, session, False
