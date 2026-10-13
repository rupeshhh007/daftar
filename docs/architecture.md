# Architecture specification

The canonical product specification is [`../BLUEPRINT.md`](../BLUEPRINT.md). Milestone 1B.1 adds the
durable mission substrate while intentionally deferring Gemini/LangGraph execution, the dashboard,
and the office.

## Mission transaction boundary

Creating a mission uses PostgreSQL's unique `(project_id, idempotency_key)` constraint plus
`INSERT ... ON CONFLICT DO NOTHING`. The winner creates the run, initial events, and planning job in
one transaction. A concurrent identical request returns that run after the winning transaction
commits; different content returns `409 IDEMPOTENCY_KEY_REUSED`. Cancellation locks active job rows
before the run row, clears any lease, marks jobs cancelled, changes the run state, and appends the
event in one transaction.

Run transitions are explicit in `missions.py`. `PLAN_APPROVED`, `REJECTED`, `CANCELLED`, and `FAILED`
are terminal. This milestone only advances new missions from `CREATED` to `QUEUED`; it does not claim
that planning happened.

## PostgreSQL queue and fencing

Workers claim eligible jobs with `SELECT ... FOR UPDATE OF jobs SKIP LOCKED`. A claim increments the
bounded attempt count and assigns a worker ID, random lease token, and expiry. The lease token is a
fencing generation: every renewal, retry release, or completion must lock the job and validate the
worker, token, state, and unexpired lease in the same transaction as its database effects. A stale
worker receives `409 JOB_LEASE_LOST` and must discard its result.

Fresh queued jobs are claimable only while their run is `QUEUED`. Expired running jobs are
reclaimable while attempts remain when their run is `QUEUED` or `PLANNING`, which permits recovery
after a worker has truthfully started planning. Terminal run states are never eligible and cannot be
resurrected. An expired final attempt atomically fails the job and its nonterminal run and appends
`run.failed`. Graceful workers may release a job with a bounded delay; a crashed worker relies on
lease expiry. Queue operations that also change run state lock the job before the run, matching
cancellation's lock order. Reclaiming replaces the lease token but does not append another planning
transition event; the run remains `PLANNING` and the journal remains an account of domain state. A
graceful retry released from `PLANNING` atomically returns the run to `QUEUED` and appends
`run.queued`, so the delayed queued job becomes eligible without claiming that work is active.

This fence protects PostgreSQL effects only. A future worker must make external provider/tool calls
idempotent where possible and must revalidate its lease before committing their results. A lease
cannot undo an irreversible external side effect performed before ownership was lost.

## Event consistency and delivery

The run row owns the next event sequence and is locked for every append. Unique database constraints
are the final guard against duplicate sequence numbers. State and event writes share a transaction.
SSE is a replay/poll transport over this journal, not a second activity system. Precise snapshot,
cursor, event-name, heartbeat, and reconnect behavior is documented in [`events.md`](events.md).
