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

Phase A freezes these contracts but does not emit or stream events. Event persistence, ordering,
replay, and SSE delivery are Phase B work.
