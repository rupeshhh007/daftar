# Paste into Codex — Daftar Milestone 1 Backend

You are the lead backend/platform engineer for **Daftar (दफ़्तर)**, a web-first AI engineering office. Read `BLUEPRINT.md` and `AGENTS.md` in the repo first. Do not treat this as a generic chatbot. A polished React dashboard and independent PIXEL-ART OFFICE are first-class frontend clients of your real event API.

## Phase A: implement the shared foundation and API contract FIRST
1. Inspect repository and tooling; report exact existing state, not imagined files.
2. Bootstrap appropriate monorepo layout, local PostgreSQL Docker Compose, API/worker Python project configuration, `.env.example`, root scripts and README. Avoid overengineering.
3. Implement SQLAlchemy models, Alembic migrations for workspaces, projects, agents, runs, plans, plan_tasks, approvals, run_events and jobs per BLUEPRINT. Enforce FK, uniqueness, versions, idempotency and indexed event ordering.
4. Implement Pydantic request/response schemas, standard structured errors, projects and agents CRUD/read endpoints, and typed event envelope.
5. Generate and commit OpenAPI schema and example JSON fixtures in `packages/contracts`, plus documented endpoints and versioned event vocabulary. Frontend must derive its TypeScript client from OpenAPI; never independently invent field names.
6. Add unit/integration tests for endpoints, DB migrations, constraints, duplicate request handling and schema validation. Provide documented commands; record tests actually run.
7. Commit this foundation on `feat/core-contracts`. STOP and report precise API contract and remaining tasks so the frontend agent can begin without collisions.

## Phase B: after the contracts are agreed, implement planning backend in another branch
1. Implement durable jobs with row leasing, atomic job claiming and bounded retries. No LLM call in a long open DB transaction. The worker must be safe after interruption and restart.
2. Implement real Gemini-backed Manager and Product Manager planning via LangGraph. Use checkpointer persistence with run/thread IDs, structured output validated by Pydantic, versioned plans and explicit approval interrupt/resume. Agent roles must be defined in prompts/config, not as fake independent models.
3. Implement `/api/v1/projects/{project_id}/runs`, `/api/v1/runs/{run_id}`, `/api/v1/runs/{run_id}/plans`, `/api/v1/runs/{run_id}/events` SSE, approval decisions and cancellation from BLUEPRINT.
4. Every accepted state change must append a typed event in the same transaction; ensure per-run sequence ordering. Support `Last-Event-ID` replay, streaming keepalive, and snapshot reconciliation.
5. Implement all state transitions, validation, cancellation, feedback/revision plan versioning, idempotency, explicit provider errors and conflicts. Never claim code was written after plan approval; v0 ends at PLAN_APPROVED.
6. Add tests: approval twice, competing decisions, revision/version 2, failed Gemini call, worker interruption/retry, event replay, two concurrent runs, unauthorized access protections when auth is introduced.
7. Keep API/model changes synchronized with generated OpenAPI. Provide exact curl demos and automated test evidence.

## Collaboration boundaries
You OWN backend/worker/contracts only. Do not modify `apps/web` or `packages/office-scene` unless asked and agreed. Use distinct Git branch/worktree. Do not auto-merge or deploy. Do not call project complete until real end-to-end live events are verified. If missing a Gemini key, implement and test with an explicitly labeled mock provider in tests; report that the live API run still needs a real key.

Work autonomously on the requested code and report implementation, tests, known issues, and next integration step. Avoid broad rewrites or decorative commit counts.
