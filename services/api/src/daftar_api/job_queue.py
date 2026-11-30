from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from daftar_api.domain import EventType, JobKind, JobState, RunState
from daftar_api.errors import ApiError
from daftar_api.events import append_run_event
from daftar_api.missions import NONTERMINAL_RUN_STATES, get_run_or_404, transition_run
from daftar_api.models import Job, Project, Run
from daftar_api.schemas import EventPayload


class LeaseLostError(ApiError):
    def __init__(self) -> None:
        super().__init__(409, "JOB_LEASE_LOST", "Job lease is missing, expired, or owned elsewhere")


def _utcnow() -> datetime:
    return datetime.now(UTC)


def planning_queue_status(db: Session, *, now: datetime | None = None) -> dict[str, int | None]:
    """Read aggregate planning pressure without exposing missions or touching leases."""
    measured_at = now or _utcnow()
    queued = Job.state == JobState.QUEUED.value
    running = Job.state == JobState.RUNNING.value
    ready = queued & (Job.available_at <= measured_at)
    ready_jobs, delayed_jobs, leased_jobs, expired_leases, oldest_ready = db.execute(
        select(
            func.count().filter(ready),
            func.count().filter(queued & (Job.available_at > measured_at)),
            func.count().filter(running & (Job.lease_until > measured_at)),
            func.count().filter(running & (Job.lease_until <= measured_at)),
            func.min(Job.available_at).filter(ready),
        ).where(Job.job_kind == JobKind.PLAN_RUN.value, or_(queued, running))
    ).one()
    return {
        "ready_jobs": ready_jobs,
        "delayed_jobs": delayed_jobs,
        "leased_jobs": leased_jobs,
        "expired_leases": expired_leases,
        "oldest_ready_seconds": int((measured_at - oldest_ready).total_seconds())
        if oldest_ready is not None
        else None,
    }


def _clear_lease(job: Job) -> None:
    job.lease_until = None
    job.lease_owner = None
    job.lease_token = None


def _fail_exhausted_jobs(
    db: Session,
    now: datetime,
    workspace_id: uuid.UUID | None = None,
    *,
    require_chatgpt_policies: bool = False,
) -> None:
    exhausted = list(
        db.scalars(
            select(Job)
            .join(Run, Run.id == Job.run_id)
            .join(Project, Project.id == Run.project_id)
            .where(
                *([Project.workspace_id == workspace_id] if workspace_id else []),
                *(
                    [
                        Run.provider_policies.contains(
                            {
                                "MANAGER": {"provider_id": "chatgpt_plan"},
                                "PRODUCT_MANAGER": {"provider_id": "chatgpt_plan"},
                            }
                        )
                    ]
                    if require_chatgpt_policies
                    else []
                ),
                Job.state == JobState.RUNNING.value,
                Job.lease_until <= now,
                Job.attempts >= Job.max_attempts,
            )
            .order_by(Job.id)
            .with_for_update(of=Job, skip_locked=True)
        ).all()
    )
    for job in exhausted:
        run = get_run_or_404(db, job.run_id, for_update=True)
        job.state = JobState.FAILED.value
        job.last_error = "Job lease expired after the maximum number of attempts"
        _clear_lease(job)

        current = RunState(run.state)
        if current in NONTERMINAL_RUN_STATES:
            run.state = RunState.FAILED.value
            run.error_code = "JOB_RETRIES_EXHAUSTED"
            append_run_event(
                db,
                run.id,
                EventType.RUN_FAILED,
                EventPayload(
                    previous_state=current,
                    state=RunState.FAILED,
                    error_code=run.error_code,
                    message=job.last_error,
                ),
            )


def claim_next_job(
    db: Session,
    worker_id: str,
    *,
    lease_duration: timedelta = timedelta(seconds=30),
    now: datetime | None = None,
    workspace_id: uuid.UUID | None = None,
    require_chatgpt_policies: bool = False,
) -> Job | None:
    if not worker_id or len(worker_id) > 100:
        raise ValueError("worker_id must contain between 1 and 100 characters")
    if lease_duration <= timedelta(0):
        raise ValueError("lease_duration must be positive")

    claim_time = now or _utcnow()
    _fail_exhausted_jobs(
        db, claim_time, workspace_id, require_chatgpt_policies=require_chatgpt_policies
    )

    job = db.scalar(
        select(Job)
        .join(Run, Run.id == Job.run_id)
        .join(Project, Project.id == Run.project_id)
        .where(
            *([Project.workspace_id == workspace_id] if workspace_id else []),
            *(
                [
                    Run.provider_policies.contains(
                        {
                            "MANAGER": {"provider_id": "chatgpt_plan"},
                            "PRODUCT_MANAGER": {"provider_id": "chatgpt_plan"},
                        }
                    )
                ]
                if require_chatgpt_policies
                else []
            ),
            Job.attempts < Job.max_attempts,
            or_(
                and_(
                    Run.state == RunState.QUEUED.value,
                    Job.state == JobState.QUEUED.value,
                    Job.available_at <= claim_time,
                ),
                and_(
                    Run.state.in_([RunState.QUEUED.value, RunState.PLANNING.value]),
                    Job.state == JobState.RUNNING.value,
                    Job.lease_until <= claim_time,
                ),
            ),
        )
        .order_by(Job.available_at, Job.created_at, Job.id)
        .with_for_update(of=Job, skip_locked=True)
        .limit(1)
    )
    if job is None:
        return None

    job.state = JobState.RUNNING.value
    job.attempts += 1
    job.lease_owner = worker_id
    job.lease_token = uuid.uuid4()
    job.lease_until = claim_time + lease_duration
    job.last_error = None
    db.flush()
    return job


def lock_owned_job(
    db: Session,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
    *,
    now: datetime | None = None,
) -> Job:
    job = db.scalar(select(Job).where(Job.id == job_id).with_for_update())
    validation_time = now or _utcnow()
    if (
        job is None
        or job.state != JobState.RUNNING.value
        or job.lease_owner != worker_id
        or job.lease_token != lease_token
        or job.lease_until is None
        or job.lease_until <= validation_time
    ):
        raise LeaseLostError()
    return job


def renew_job_lease(
    db: Session,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
    *,
    lease_duration: timedelta = timedelta(seconds=30),
    now: datetime | None = None,
) -> Job:
    if lease_duration <= timedelta(0):
        raise ValueError("lease_duration must be positive")
    renewal_time = now or _utcnow()
    job = lock_owned_job(db, job_id, worker_id, lease_token, now=renewal_time)
    job.lease_until = renewal_time + lease_duration
    db.flush()
    return job


def complete_job(
    db: Session,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
    *,
    now: datetime | None = None,
) -> Job:
    job = lock_owned_job(db, job_id, worker_id, lease_token, now=now)
    job.state = JobState.SUCCEEDED.value
    _clear_lease(job)
    db.flush()
    return job


def release_job_for_retry(
    db: Session,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
    error: str,
    *,
    retry_delay: timedelta = timedelta(0),
    now: datetime | None = None,
) -> Job:
    if retry_delay < timedelta(0):
        raise ValueError("retry_delay cannot be negative")
    release_time = now or _utcnow()
    job = lock_owned_job(db, job_id, worker_id, lease_token, now=release_time)
    job.last_error = error[:10_000]
    _clear_lease(job)
    if job.attempts >= job.max_attempts:
        job.state = JobState.FAILED.value
        run = get_run_or_404(db, job.run_id, for_update=True)
        current = RunState(run.state)
        if current in NONTERMINAL_RUN_STATES:
            run.state = RunState.FAILED.value
            run.error_code = "JOB_RETRIES_EXHAUSTED"
            append_run_event(
                db,
                run.id,
                EventType.RUN_FAILED,
                EventPayload(
                    previous_state=current,
                    state=RunState.FAILED,
                    error_code=run.error_code,
                    message=job.last_error,
                ),
            )
    else:
        job.state = JobState.QUEUED.value
        job.available_at = release_time + retry_delay
        run = get_run_or_404(db, job.run_id, for_update=True)
        if RunState(run.state) == RunState.PLANNING:
            transition_run(
                db,
                run,
                RunState.QUEUED,
                EventType.RUN_QUEUED,
                message="Planning job scheduled for retry",
            )
    db.flush()
    return job


def fail_job(
    db: Session,
    job_id: uuid.UUID,
    worker_id: str,
    lease_token: uuid.UUID,
    error: str,
    error_code: str,
    *,
    now: datetime | None = None,
) -> Job:
    job = lock_owned_job(db, job_id, worker_id, lease_token, now=now)
    job.state = JobState.FAILED.value
    job.attempts = job.max_attempts
    job.last_error = error[:10_000]
    _clear_lease(job)
    run = get_run_or_404(db, job.run_id, for_update=True)
    current = RunState(run.state)
    if current in NONTERMINAL_RUN_STATES:
        run.state = RunState.FAILED.value
        run.error_code = error_code[:80]
        append_run_event(
            db,
            run.id,
            EventType.RUN_FAILED,
            EventPayload(
                previous_state=current,
                state=RunState.FAILED,
                error_code=run.error_code,
                message=job.last_error,
            ),
        )
    db.flush()
    return job
