# Daftar (दफ़्तर) — Product & Engineering Blueprint v0.1

**Status:** implementation specification, not an implemented product.  
**Product:** web-first AI engineering office, sharing a backend with a future Tauri desktop client and local execution runner.  
**Non-negotiable:** the pixel-art office is a first-class, separate, real-time product surface, not a later marketing gimmick.

## 1. Product promise and hard boundaries

Users create a project, describe a goal, observe specialized AI agents build a structured plan, inspect work and decide what proceeds. The main workspace is a professional, minimal dashboard; the **Daftar Office** is a real 2D scene that renders the same authentic events from the backend. Both must agree after refresh, disconnection, and opening a separate browser window.

**Milestone 1 scope:** create/list a project, submit a mission, Manager/PM planning, structured plan + tasks, review/approve/request changes/reject, persistent events, SSE live updates, fully usable pixel-art office with correct states. Plan approval marks *planning complete*, not *code shipped*.

**Explicitly out of scope for milestone 1:** arbitrary repository modification, executing shell commands, GitHub write actions, deploying code, paid multiuser cloud hosting, and automatically merging PRs. Engineer and Reviewer can appear in the office as *not yet activated* or *unassigned*, never pretend to execute.

## 2. UI information architecture

Routes (adjust route syntax to chosen router):
- `/` — landing page and product explanation.
- `/app` — project selection/create screen.
- `/app/projects/:projectId` — project overview + current mission + activity.
- `/app/projects/:projectId/missions/:runId` — mission plan, structured tasks, live timeline, approval form.
- `/app/projects/:projectId/office` — **dedicated independent page** with the pixel office; accessible using `Open in new window` via a user-initiated click, as well as normal navigation. Open in a new tab if the popup is blocked.

Components:
- `AppShell`, `ProjectSidebar`, `ProjectSwitcher`, `ThemeTokens`, `StatusBadge`.
- `ProjectOverview`, `MissionComposer`, `AgentRoster`, `LiveActivityTimeline`.
- `MissionDetail`, `PlanSummary`, `PlannedTaskList`, `ApprovalPanel`, `EventConnectionStatus`.
- `OfficePage`, `OfficeCanvas`, `OfficeMap`, `AgentSprite`, `AgentDetailsPanel`, `OfficeConnectionStatus`, `OfficeLegend`, `OfficeEventAdapter`.

Visual direction: dark graphite, off-white type, restrained acid-lime accents, meticulous spacing, crisp dividers, rich interaction microstates. No generic gradients or oversized dashboard cards. Pixel art is playful, original, and legible with four distinctive areas: planning table, workstations, review corner, approval/waiting area. Give different agent roles small unique sprite identities. Prefer licensed/original artwork with attribution; no copying Guildly assets.

Office is **interactive**: click an agent for its role, state, assigned mission, and last real event; toggle live activity overlays; show graceful disconnected state. Respect reduced motion, WebGL-unavailable fallback, keyboard navigation, and readable text equivalents.

## 3. Technical architecture

Monorepo, using pnpm for JS and uv or standard Python packaging for Python:

```
daftar/
  apps/
    web/                    # React 19, Vite, TS, Tailwind, shadcn/ui
    desktop/                # later Tauri wrapper
  services/
    api/                    # FastAPI, Pydantic, SQLAlchemy, Alembic
    worker/                 # LangGraph planning job worker
  packages/
    contracts/              # OpenAPI-generated client/types; no manual divergence
    office-scene/           # PixiJS v8 + @pixi/react; UI-only
  infrastructure/
    docker-compose.yml      # Postgres for local dev
  docs/
    product.md
    architecture.md
    events.md
  AGENTS.md
```

**Local first:** serve Vite locally, API locally, PostgreSQL in Docker. Gemini API credential read from local environment, never sent to browser. Single-user developer mode must bind locally and must not be exposed to the public internet without real authentication and authorization. Future hosted mode uses scoped users, workspace membership, billing, and isolated cloud workers. Future desktop Tauri client reuses web UI and adds a permissioned local runner (never permit direct local file access from the hosted browser).

**API** writes PostgreSQL state and enqueues durable planning work. A worker claims jobs and executes LangGraph. LangGraph uses a durable PostgreSQL checkpointer with stable `thread_id = run_id` and checkpoints for human intervention. **Do not** run long LLM calls in a synchronous HTTP request or hold a DB transaction open across model calls. For v0.1 a small PostgreSQL jobs table can act as a queue using atomic claims with `FOR UPDATE SKIP LOCKED`; implement leases and retries and make all outputs idempotent. Redis can be added after there is a demonstrated need.

**Events:** append domain events transactionally to Postgres. Every event has a strictly increasing `run_seq`, created by locking the `runs` row before assigning/inserting a sequence. Emit `event_id = run_seq` in `/runs/:id/events` SSE. On connection, fetch a snapshot and replay from `Last-Event-ID` (or a supplied cursor) before continuing live. Provide reconnect and keepalive handling. The office and timeline consume the same typed event payloads; no second fabricated activity channel.

## 4. Database, Alembic migrations (minimum viable)

Use UUID primary keys, UTC timestamps, FK constraints, appropriate indexes, and explicit enum/check constraints where helpful.

1. `workspaces(id, name, created_at)` — seed one local workspace.
2. `projects(id, workspace_id, name, description, created_at, updated_at)`.
3. `agents(id, project_id, role, display_name, persona_version, enabled, created_at)` — unique `(project_id, role)` for the initial named agents.
4. `runs(id, project_id, request_text, state, next_seq, created_at, updated_at, error_code, idempotency_key)` — unique `(project_id, idempotency_key)`.
5. `plans(id, run_id, version, summary, structured_spec JSONB, created_at)` — unique `(run_id, version)`; plans immutable once proposed.
6. `plan_tasks(id, plan_id, ordinal, title, description, assignee_role, acceptance_criteria JSONB)`.
7. `approvals(id, run_id, plan_id, state, decision, feedback, decided_at, created_at)` — one approval per proposed plan, enforced uniquely.
8. `run_events(id UUID, run_id, run_seq, event_type, agent_id nullable, payload JSONB, occurred_at)` — unique `(run_id, run_seq)`, indexed for fast replay.
9. `jobs(id, run_id, job_kind, state, available_at, lease_until, attempts, last_error, created_at)` — job lease/retry; prevent duplicate in-flight work.

The LangGraph checkpointer maintains its own storage schema; avoid implementing a second ad hoc persistence mechanism for graph internals. Agent's effective live UI state is **derived** from events + current run state, not manually animated on a timer.

## 5. State machine

Run states for milestone 1:

```
CREATED -> QUEUED -> PLANNING -> AWAITING_APPROVAL
                                          |   |
                                          |   +-- request_changes --> QUEUED (new plan version)
                                          +------ approve ----------> PLAN_APPROVED (terminal for v0.1)
                                          +------ reject -----------> REJECTED (terminal)
*Any nonterminal state* -- cancel --> CANCELLED
QUEUED/PLANNING -- unrecoverable failure --> FAILED
```

There must be no transition from `PLAN_APPROVED` to `code shipped`. Retries may produce a new plan version only as permitted. Invalid transitions return `409 Conflict`. Repeated decisions with the same idempotency key are safe and do not double-advance state. A losing concurrent approval request is rejected with `409`, rather than silently overwriting another decision.

LangGraph planning nodes: `validate_request -> manager_outline -> pm_breakdown -> validate_plan_schema -> persist_plan_and_request_approval -> interrupt_for_approval`. Human decision resumes the same run/thread. For revisions, persist feedback and produce version N+1; all prior versions remain visible. Store only user-facing summaries, task artifacts, and tool results—never expose private model reasoning traces.

## 6. API contract, version 1

Use JSON for ordinary routes; Pydantic schemas are the source of truth, OpenAPI generates TypeScript types. Return standard errors `{error: {code, message, request_id}}`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/projects` | list projects |
| POST | `/api/v1/projects` | create project |
| GET | `/api/v1/projects/{project_id}` | project snapshot |
| GET | `/api/v1/projects/{project_id}/agents` | agent roster/state |
| POST | `/api/v1/projects/{project_id}/runs` | create a mission, with `Idempotency-Key` header |
| GET | `/api/v1/runs/{run_id}` | current mission snapshot |
| GET | `/api/v1/runs/{run_id}/plans` | plan history, tasks, current version |
| GET | `/api/v1/runs/{run_id}/events` | SSE, resumable via `Last-Event-ID` |
| POST | `/api/v1/approvals/{approval_id}/decisions` | approve, request_changes, reject |
| POST | `/api/v1/runs/{run_id}/cancel` | cancel if nonterminal |
| GET | `/api/v1/health` | health/readiness info (non-secret) |

Sample create-run request: `{ "request_text": "Build a habit tracker with accounts", "title": "Habit Tracker" }`.

Sample approval decision: `{ "decision": "request_changes", "expected_plan_version": 1, "feedback": "Add accessibility acceptance criteria" }`.

All changes to state and corresponding events are committed in one transaction. Use canonical `run_id`, `plan_id`, and `agent_id` references everywhere. Project/user authorization must precede any data access in the hosted phase.

## 7. Typed domain events and office mapping

Example event:

```json
{
  "event_id": "a-valid-uuid",
  "run_id": "run-uuid",
  "run_seq": 12,
  "type": "agent.started",
  "agent_id": "agent-uuid",
  "occurred_at": "2026-10-13T08:00:00Z",
  "payload": { "role": "PRODUCT_MANAGER", "activity": "drafting_tasks" }
}
```

Defined types for milestone 1: `run.created`, `run.queued`, `run.state_changed`, `agent.started`, `agent.status_changed`, `agent.stopped`, `plan.proposed`, `approval.requested`, `approval.resolved`, `run.failed`, `run.cancelled`. Use stable schema names, version the envelope when changed.

Mapping rules (explicit, deterministic):
- `MANAGER + agent.started(activity=outlining)` -> planning table; show `planning`.
- `PRODUCT_MANAGER + agent.started(activity=drafting_tasks)` -> planning desk; show `writing specification`.
- `agent.stopped` -> desk/idle unless other live activity remains.
- `approval.requested` -> relevant agent displays `waiting for approval`, no keyboard typing.
- `run.failed` -> agent shows `error`, with accessible details.
- `run.cancelled` -> associated active agents go idle/cancelled.
- `PLAN_APPROVED` -> *Planning approved* celebration, **not** completed software.

For the office, first fetch snapshot, then subscribe to SSE. On reconnect, replay persisted events and reconcile with the latest snapshot. An active sprite must never be inferred merely from random timers, fabricated LLM text, or animations. Ambient idle character animations may continue, clearly distinguishable from task execution. No fictional task output in demo mode; if demo data is shown, label it `Sample data`.

## 8. Milestone 1 sequence

**Step A — Codex foundation (merge first)**
- Initialize monorepo, docs, checks, PostgreSQL compose, FastAPI skeleton and Alembic.
- Create schema, Pydantic models, deterministic API/event contracts, and mockable provider interface.
- Build health, projects, agents endpoints, tests, OpenAPI export. Publish frozen API contract and example payloads.

**Step B — parallel branches**
- Codex: worker, real Gemini planning, checkpointing, queue, approvals, SSE, migrations, integration tests.
- Antigravity: polished dashboard + separate full-screen pixel-office route, sprite engine, real event adapter, UI tests, browser screenshots. Build against the frozen API contracts; use temporary fixtures **only in component development**, never fake live activity in deployed mode.

**Step C — integration**
- Merge both via reviewed PRs. Exercise real user flow, 2-tab real-time consistency, reconnect, revisions, and failure handling. Record final screenshots and test logs. Finish with a working local demo and clear README commands.

Suggested branch names: `feat/core-contracts`, `feat/planning-backend`, `feat/workspace-office-ui`, `integration/m1`.

## 9. Acceptance tests — definition of done

- Clone -> configure env -> start Postgres/api/worker/web using documented steps.
- Create project and mission; Manager + PM produce a validated structured plan and tasks using a real provider key.
- Plan approval/revision/rejection persists and state transitions are correct; revision increments plan version.
- Both dashboard and Office update from persisted backend events, including when Office is open in a separate browser window.
- Browser reload mid-run recovers truthful state, resuming SSE after a disconnect avoids missing/duplicated visible events.
- Kill/restart worker during a planning run; recovery follows lease/checkpoint semantics and does not create duplicate plans/approval requests.
- Duplicate approval requests cannot create duplicate side effects; conflicting requests return clear errors.
- Missing/invalid model credential shows explicit error state and never silently displays a fake success.
- UI is navigable at laptop size and accessible; office has keyboard-accessible agent details and reduced-motion handling.
- No arbitrary code/shell execution in milestone 1, no public app without auth, no secret keys in source or client bundle.

## 10. Later phases

M2: real Engineer agent, repo import, isolated Git worktree and bounded safe tools, tests/diff review.  
M3: Reviewer agent, approval-gated PR creation, error recovery, evals and budget limits.  
M4: parallel agent tasks, model/provider selection, full agent office cast.  
M5: user auth and team workspaces, isolated hosted workers and deployments.  
M6: Tauri desktop wrapper with secure local execution runner, carefully scoped permissions.
