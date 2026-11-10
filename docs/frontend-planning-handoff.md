# Planning frontend handoff

Milestone 1B.2 makes these previously frozen routes functional:

- `GET /api/v1/runs/{run_id}/plans` returns immutable versions in ascending order.
- `POST /api/v1/approvals/{approval_id}/decisions` accepts `approve`, `request_changes`, or
  `reject`, an `expected_plan_version`, and an `Idempotency-Key` header.

The run snapshot is the recovery authority. `current_plan` is the latest committed plan;
`pending_approval` is present only in `AWAITING_APPROVAL`; `run.next_seq - 1` is the event cursor.
Never infer activity from `PLANNING` alone.

Daftar Live should consume the existing SSE journal. An agent is visibly active only after
`agent.started` / `agent.status_changed` with `ACTIVE`; `agent.stopped` ends it. Current activity
names are `outlining` for Manager and `drafting_tasks` for Product Manager. `plan.proposed` means a
validated plan is committed, while `approval.requested` means human input is required.

For revisions, submit `request_changes` with nonblank feedback and the visible plan version. The
response resolves that approval, the run returns to `QUEUED`, and a new worker job eventually
creates version N+1. Keep showing earlier versions from the plan-history route. Approval only means
planning approval: Engineer/Reviewer execution, repository writes, deployment, and Phase B code
execution remain unavailable.
