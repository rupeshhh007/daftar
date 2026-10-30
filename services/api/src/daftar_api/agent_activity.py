"""Project roster projections of actual durable build/check work, never animated activity."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session, load_only, raiseload

from daftar_api.domain import AgentRole, AgentStatus
from daftar_api.events import event_envelope
from daftar_api.models import (
    Agent,
    BuildAgentReview,
    BuildPublication,
    Plan,
    RunEvent,
    TeamBuild,
    TeamVerification,
)
from daftar_api.schemas import AgentResponse


def operational_agent(db: Session, agent: Agent) -> AgentResponse | None:
    now = datetime.now(UTC)
    provider_id: str | None = None
    model: str | None = None
    if agent.role == AgentRole.ENGINEER.value:
        result = db.execute(
            select(TeamBuild, Plan.run_id)
            .options(
                load_only(
                    TeamBuild.id,
                    TeamBuild.state,
                    TeamBuild.lease_until,
                    TeamBuild.updated_at,
                    TeamBuild.provider_policy,
                    raiseload=True,
                )
            )
            .join(Plan, Plan.id == TeamBuild.plan_id)
            .where(TeamBuild.project_id == agent.project_id)
            .order_by(
                func.coalesce(
                    and_(TeamBuild.state == "GENERATING", TeamBuild.lease_until > now), False
                ).desc(),
                TeamBuild.updated_at.desc(),
                TeamBuild.id.desc(),
            )
            .limit(1)
        ).first()
        if result is None:
            return None
        build, run_id = result
        if build.provider_policy:
            provider_id, model = (
                build.provider_policy["provider_id"],
                build.provider_policy["model"],
            )
        live = build.state == "GENERATING" and bool(build.lease_until and build.lease_until > now)
        status, activity = {
            "QUEUED": (AgentStatus.IDLE, "Patch queued"),
            "GENERATING": (
                (AgentStatus.ACTIVE, "Generating patch")
                if live
                else (AgentStatus.ERROR, "Build worker lease expired")
            ),
            "REVIEW": (AgentStatus.WAITING_FOR_APPROVAL, "Patch ready for human review"),
            "FAILED": (AgentStatus.ERROR, "Patch generation failed"),
            "INTERRUPTED": (AgentStatus.ERROR, "Patch generation interrupted"),
            "CANCELLED": (AgentStatus.IDLE, "Patch generation stopped"),
        }[build.state]
        if build.state == "REVIEW":
            checking = db.scalar(
                select(TeamVerification.state)
                .where(TeamVerification.build_id == build.id)
                .order_by(TeamVerification.created_at.desc())
                .limit(1)
            )
            reviewing = db.scalar(
                select(BuildAgentReview.state)
                .where(BuildAgentReview.build_id == build.id)
                .order_by(BuildAgentReview.created_at.desc())
                .limit(1)
            )
            if checking in {"QUEUED", "RUNNING"}:
                status, activity = AgentStatus.IDLE, "Patch handed to verification"
            elif reviewing in {"QUEUED", "RUNNING"}:
                status, activity = AgentStatus.IDLE, "Patch handed to reviewer"
        publication = (
            db.scalar(select(BuildPublication).where(BuildPublication.build_id == build.id))
            if build.state == "REVIEW"
            else None
        )
        if publication is not None and publication.state == "PUBLISHED":
            status, activity = AgentStatus.IDLE, "Draft PR created; human review pending"
        event_query = select(RunEvent).where(
            RunEvent.run_id == run_id,
            RunEvent.event_type.in_(
                [
                    "build.queued",
                    "build.started",
                    "build.ready",
                    "build.failed",
                    "build.cancelled",
                    "publication.updated",
                ]
            ),
            RunEvent.payload["build_id"].astext == str(build.id),
        )
    elif agent.role == AgentRole.REVIEWER.value:
        review_result = db.execute(
            select(BuildAgentReview, Plan.run_id)
            .join(TeamBuild, TeamBuild.id == BuildAgentReview.build_id)
            .join(Plan, Plan.id == TeamBuild.plan_id)
            .where(TeamBuild.project_id == agent.project_id)
            .order_by(BuildAgentReview.created_at.desc())
            .limit(1)
        ).first()
        latest_verification_time = db.scalar(
            select(TeamVerification.updated_at)
            .join(TeamBuild, TeamBuild.id == TeamVerification.build_id)
            .where(TeamBuild.project_id == agent.project_id)
            .order_by(TeamVerification.updated_at.desc())
            .limit(1)
        )
        if review_result and (
            latest_verification_time is None
            or review_result[0].created_at >= latest_verification_time
        ):
            review, review_run_id = review_result
            live = review.state == "RUNNING" and bool(
                review.lease_until and review.lease_until > now
            )
            review_status = (
                AgentStatus.ACTIVE
                if live
                else AgentStatus.ERROR
                if review.state in {"FAILED", "INTERRUPTED", "RUNNING"}
                else AgentStatus.IDLE
            )
            activity = (
                "Review queued"
                if review.state == "QUEUED"
                else "Inspecting source and check evidence"
                if live
                else "Review complete: "
                + str((review.assessment or {}).get("verdict", "unknown")).lower().replace("_", " ")
                if review.state == "COMPLETED"
                else "Review stopped"
            )
            return AgentResponse(
                id=agent.id,
                project_id=agent.project_id,
                role=AgentRole.REVIEWER,
                display_name="Reviewer",
                persona_version=agent.persona_version,
                enabled=True,
                status=review_status,
                activity=activity,
                provider_id=review.provider_policy.get("provider_id"),
                model=review.provider_policy.get("model"),
                active_run_id=review_run_id if live else None,
                created_at=agent.created_at,
            )
        verification_result = db.execute(
            select(TeamVerification, Plan.run_id)
            .options(
                load_only(
                    TeamVerification.id,
                    TeamVerification.state,
                    TeamVerification.phase,
                    TeamVerification.lease_until,
                    TeamVerification.updated_at,
                    raiseload=True,
                ),
                raiseload("*"),
            )
            .join(TeamBuild, TeamBuild.id == TeamVerification.build_id)
            .join(Plan, Plan.id == TeamBuild.plan_id)
            .where(TeamBuild.project_id == agent.project_id)
            .order_by(
                func.coalesce(
                    and_(TeamVerification.state == "RUNNING", TeamVerification.lease_until > now),
                    False,
                ).desc(),
                TeamVerification.updated_at.desc(),
                TeamVerification.id.desc(),
            )
            .limit(1)
        ).first()
        if verification_result is None:
            return None
        attempt, run_id = verification_result
        live = attempt.state == "RUNNING" and bool(
            attempt.lease_until and attempt.lease_until > now
        )
        status, activity = {
            "QUEUED": (AgentStatus.IDLE, "Checks queued"),
            "RUNNING": (
                (AgentStatus.ACTIVE, attempt.phase)
                if live
                else (AgentStatus.ERROR, "Verification worker lease expired")
            ),
            "PASSED": (AgentStatus.IDLE, "Configured checks passed; human review pending"),
            "FAILED": (AgentStatus.ERROR, "Configured checks failed"),
            "INTERRUPTED": (AgentStatus.ERROR, "Verification interrupted"),
            "CANCELLED": (AgentStatus.IDLE, "Verification stopped"),
        }[attempt.state]
        event_query = select(RunEvent).where(
            RunEvent.run_id == run_id,
            RunEvent.event_type.like("verification.%"),
            RunEvent.payload["verification_id"].astext == str(attempt.id),
        )
    else:
        return None

    event = db.scalar(event_query.order_by(RunEvent.run_seq.desc()).limit(1))
    return AgentResponse(
        id=agent.id,
        project_id=agent.project_id,
        role=AgentRole(agent.role),
        display_name="Verification"
        if agent.role == AgentRole.REVIEWER.value
        else agent.display_name,
        persona_version=agent.persona_version,
        enabled=True,
        status=status,
        activity=activity,
        provider_id=provider_id,
        model=model,
        active_run_id=run_id
        if status in {AgentStatus.ACTIVE, AgentStatus.WAITING_FOR_APPROVAL}
        else None,
        last_event=event_envelope(event) if event else None,
        created_at=agent.created_at,
    )
