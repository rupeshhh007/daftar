# Domain events v1

The versioned event envelope and vocabulary are published in
`packages/contracts/openapi.json`. Milestone 1 event types are:

- `run.created`
- `run.queued`
- `run.state_changed`
- `agent.started`
- `agent.status_changed`
- `agent.stopped`
- `plan.proposed`
- `approval.requested`
- `approval.resolved`
- `run.failed`
- `run.cancelled`

Mission creation emits `run.created` followed by `run.queued`. The worker emits Manager activity
`outlining` and Product Manager activity `drafting_tasks` only around actual provider calls. It emits
`plan.proposed` and `approval.requested` only after durable persistence. Decisions emit
`approval.resolved` plus their state transition. The server never synthesizes activity.

Agent status is projected from the journal and a currently valid planning-job lease. A stale
`ACTIVE` event cannot make the roster active after its lease expires. When a replacement worker
claims interrupted work, it records an error/stop pair before resuming. Waiting for approval does
not show either agent as active.

## Journal guarantees

- Events are append-only. `(run_id, run_seq)` is unique in PostgreSQL.
- The run row is locked before reading and incrementing `next_seq`, serializing concurrent writers.
- The domain state change, sequence increment, and event insert use one database transaction.
- Rolled-back transactions consume no visible sequence, so committed histories are contiguous.
- Replay returns committed events in ascending `run_seq` where `run_seq > after_seq`.

`RunResponse.next_seq` is the sequence that will be assigned to the next event. Therefore the cursor
represented by a snapshot is `next_seq - 1`. A browser can fetch `GET /api/v1/runs/{run_id}`, record
that cursor, and open:

```text
GET /api/v1/runs/{run_id}/events?after_seq={next_seq - 1}
```

Any event committed after the snapshot but before the connection is replayed because its sequence is
strictly greater than the cursor. Clients should apply an event only when its `run_seq` exceeds the
highest sequence already applied, then periodically reconcile with a new snapshot after reconnecting.

## SSE wire contract

Each persisted event is sent with an explicit SSE event name equal to the domain event type:

```text
id: 2
event: run.queued
data: {"schema_version":"1",...,"run_seq":2,"type":"run.queued"}
```

The SSE `id` is the decimal `run_seq`; the JSON `event_id` remains the event UUID. Reconnecting
EventSource clients automatically send `Last-Event-ID`. New browser EventSource connections, which
cannot set arbitrary headers, use the documented `after_seq` query parameter. When both are present,
`Last-Event-ID` is authoritative: native EventSource reconnects to the original URL (whose
`after_seq` is now stale) while advancing the header to the most recently received event. Both
cursors retain nonnegative-integer validation. A missing run returns `404 RUN_NOT_FOUND` before
streaming begins.

The server replays all events after the cursor in bounded batches of 100 before polling for new
committed events. It sends an SSE comment (`: heartbeat`) after 15 seconds without an event; comments
do not advance the cursor. Synchronous SQLAlchemy polling runs in a worker thread so it does not
block the async event loop, uses short-lived database sessions, and stops when the HTTP request
disconnects.

Milestone 1B.1 still performs one PostgreSQL query per connected stream every 0.5 seconds while
caught up. This is an explicit local-scale limitation; a later hosted deployment should replace
per-connection polling with shared notification/fan-out infrastructure after measuring demand.

## Source proposal events

`build.queued`, `build.started`, `build.ready`, `build.failed` and `build.cancelled` are persisted
in the source mission's ordered journal with the approved plan ID. They describe code proposals,
not application execution or verified tests. Dashboard and office activity subscribe to these named
SSE events. Engineer/Reviewer agents remain inactive until actual execution/review is implemented.
