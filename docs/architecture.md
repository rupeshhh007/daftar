# Architecture specification

The canonical product specification is [`../BLUEPRINT.md`](../BLUEPRINT.md). Milestone 1B.1 adds the
durable mission substrate while intentionally deferring Gemini/LangGraph execution, the dashboard,
and the office.

## Authorized runtime evolution

The original blueprint excludes repository modification and shell execution from Milestone 1. The
later owner-authorized subscription runtime creates a narrow exception: an explicitly confirmed
local coding task may run through an approved executor only in a dedicated isolated Git worktree,
with no automatic commit, push, merge, deployment, or GitHub write. Milestone 1D-A preserves that
exception and does not change the mission-planning state machine. On `main`, missions remain queued;
the separate unmerged LangGraph planning work is not copied into this branch.

Provider routing is deterministic and non-inferential. A durable `execution_requests` record stores
the task, repository, mode, recommendation, and capability fingerprint. A separate idempotent
confirmation locks that record and the registered repository, revalidates capabilities, persists
the exact confirmed configuration, creates one coding session, and only then schedules the existing
Codex runtime. PostgreSQL advisory and row locks prevent two providers from creating simultaneous
active sessions for the same repository. Existing Codex endpoints remain compatible.

The official Antigravity headless interface is represented by a bounded `agy -p ... --output-format
stream-json --sandbox` parser. It rejects missing terminal results and exit-zero tool denials, uses a
minimal environment, bounds output, redacts retained events, and terminates the process group on
timeout/cancellation. Production launch remains unavailable until installation, authentication,
and the requested permission boundary can be verified without hidden inference or credential
inspection. This is an explicit safety limitation, not simulated availability.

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
