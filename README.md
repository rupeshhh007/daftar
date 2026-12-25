# Daftar (दफ़्तर)

Daftar is an AI engineering workspace with a dashboard and a live Office. Shared workspaces support
individual sign-in, email-bound invitations, teammate task ownership and task discussions. Missions
retain their plans, generated patches, isolated check results and independent reviews. A draft PR
requires a separate owner decision on the retained patch; plan approval never publishes code.

The configured local team app runs at `http://localhost:5175/app`. A free hosted API/frontend also
exists, but hosted provider onboarding and continuous cloud execution remain release work. The
current real planning, source/review and verification workers run on the configured local host.
See [`docs/PRODUCT_ROADMAP.md`](docs/PRODUCT_ROADMAP.md),
[`docs/team-auth.md`](docs/team-auth.md) and [`docs/free-hosting.md`](docs/free-hosting.md) for the
verified boundaries. Supervised local Codex Chat/Build remains a separate local-only runtime.

## Technology stack

| Layer | Technologies | Role |
| --- | --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router | Workspace, mission views, and interactive office UI |
| Office scene | TypeScript, canvas-based office scene, waypoint pathfinding | Agent visualization and movement |
| Backend | Python, FastAPI, Pydantic, SQLAlchemy | Project, mission, runtime, and event APIs |
| Persistence | PostgreSQL, Alembic | Durable projects, jobs, events, migrations, and leases |
| Realtime | Server-Sent Events (SSE) | Event subscriptions and cursor-based replay |
| AI coding runtime | Official Codex app-server, authorized ChatGPT-plan session | Supervised local coding sessions and real diffs |
| Tooling | pnpm workspaces, uv, Docker Compose, Vitest, pytest, Ruff, mypy | Local development, contracts, and checks |

**Implementation status:** This is an actively developed local-first project, not a hosted general-purpose multi-agent service. Project and mission APIs, SSE, frontend workspace views, and supervised local runtime flows are implemented. Mission planning workers and some plan/approval routes are not yet integrated on `main`; see the status below and [architecture notes](docs/architecture.md).

## Screenshots

[Landing page](docs/screenshots/landing_page.png) · [Workspace dashboard](docs/screenshots/workspace_dashboard.png) · [Living pixel office](docs/screenshots/living_pixel_office.png) · [Mission detail](docs/screenshots/mission_detail.png)

## Prerequisites

- Python 3.12 or 3.13 and [uv](https://docs.astral.sh/uv/)
- Docker with Compose v2
- Node.js 22+ and pnpm 10 for the web app and TypeScript contracts
- macOS Keychain for OAuth credential storage (the default supported development host)
- The official `codex` CLI on `PATH` for Build mode

## Start the configured team app

After database setup and configuring the ignored `.env.team.local`, run:

```bash
.venv/bin/python scripts/run-team.py
```

Open `http://localhost:5175/app`. This starts the API, frontend, planning, source/review and
verification workers together. Ctrl+C stops them together. If a requested process fails, the stack
stops visibly. It refuses to replace an existing process on either port. Use `--roles api,web`
for UI work without starting queue workers. The helper does not create accounts, move credentials,
change approvals, configure providers, upgrade plans, or launch a mission by itself.

## Local setup

```bash
cp .env.example .env
uv sync --frozen --extra dev
docker compose -f infrastructure/docker-compose.yml up -d --wait
uv run alembic -c services/api/alembic.ini upgrade head
uv run daftar-worker --setup-checkpoints
uv run uvicorn daftar_api.main:app --reload --host 127.0.0.1 --port 8000
# In a second terminal:
uv run daftar-worker
```

Open API documentation at <http://127.0.0.1:8000/api/docs>. Keep the service on loopback. Runtime
routes have local browser session and CSRF protection and must remain on loopback. Shared account
authentication is provided separately through the explicit hosted team mode described above.
For a UI served at `http://localhost:5173`, use `http://localhost:8000` as its API base URL so the
strict SameSite runtime cookie remains same-site; the server is still bound only to loopback.

Configuration is read from `.env` using the `DAFTAR_` prefix:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DAFTAR_DATABASE_URL` | `postgresql+psycopg://daftar:daftar@localhost:5432/daftar` | SQLAlchemy connection URL |
| `DAFTAR_LOG_LEVEL` | `INFO` | Application logging level |
| `DAFTAR_CORS_ORIGINS` | `["http://localhost:5173"]` | JSON array of allowed browser origins |
| `DAFTAR_RUNTIME_OAUTH_CALLBACK_URL` | `http://127.0.0.1:8000/api/v1/runtime/auth/callback` | Exact OAuth loopback callback |
| `DAFTAR_RUNTIME_DATA_DIR` | `~/.local/share/daftar` | Host identity and isolated Codex state |
| `DAFTAR_RUNTIME_WORKTREE_ROOT` | `~/.local/share/daftar/worktrees` | Dedicated coding worktrees |
| `DAFTAR_RUNTIME_CODEX_BINARY` | `codex` | Official app-server executable |
| `DAFTAR_RUNTIME_ANTIGRAVITY_BINARY` | `agy` | Official Antigravity CLI executable |
| `DAFTAR_RUNTIME_ANTIGRAVITY_ENABLED` | `false` | Opt in to local capability probing; never bypasses safety checks |
| `DAFTAR_RUNTIME_MAX_CHAT_GENERATIONS` | `2` | Maximum simultaneous plan-backed chat streams |
| `DAFTAR_RUNTIME_CHAT_SUBSCRIBER_QUEUE_SIZE` | `256` | Per-browser-stream backpressure bound |
| `DAFTAR_RUNTIME_MAX_CODING_AGENTS` | `1` | Fixed single-agent concurrency limit; other values are rejected |
| `DAFTAR_RUNTIME_SESSION_DURATION_SECONDS` | `7200` | Maximum coding-session duration |
| `DAFTAR_RUNTIME_IDLE_PROCESS_SECONDS` | `900` | Idle app-server timeout |
| `GEMINI_API_KEY` | unset | Server-only Gemini API credential (required by worker) |
| `DAFTAR_GEMINI_MODEL` | `gemini-3.8-flash` | Explicit Gemini model ID |
| `DAFTAR_LLM_TIMEOUT_SECONDS` | `60` | Per-request provider timeout |
| `DAFTAR_LLM_MAX_RETRIES` | `2` | Transient/repair retries per agent call |
| `DAFTAR_MAX_PLANNING_TOKENS` | `8192` | Output-token cap per agent call |
| `DAFTAR_MAX_PLANNING_CALLS_PER_RUN` | `6` | Operational call budget per proposal |
| `DAFTAR_MAX_PLAN_REVISIONS` | `5` | Maximum user-requested revisions |
| `DAFTAR_WORKER_LEASE_SECONDS` | `90` | Queue lease duration and renewal basis |
| `DAFTAR_WORKER_POLL_SECONDS` | `1` | Idle queue polling interval |

The checked-in Compose password is for the local disposable database only. Use a separate secret
outside version control in any other environment.

## Database migrations

```bash
# Apply all migrations
uv run alembic -c services/api/alembic.ini upgrade head

# Roll back one migration
uv run alembic -c services/api/alembic.ini downgrade -1

# Verify model metadata has no uncommitted schema drift
uv run alembic -c services/api/alembic.ini check
```

The baseline migrations create the nine blueprint tables and seed one local workspace. Do not use
`Base.metadata.create_all()` for application setup; Alembic is the domain schema authority.
LangGraph's official checkpointer owns its checkpoint tables separately; initialize/update them
with `uv run daftar-worker --setup-checkpoints`.

## Checks

Create a separate PostgreSQL database named `daftar_test` before running integration tests.
The test runner refuses implicit database settings or names without a `test` segment.
Point migrations and checkpoint setup at that disposable database:

```bash
export DAFTAR_DATABASE_URL=postgresql+psycopg://daftar:daftar@localhost:5432/daftar_test
uv run alembic -c services/api/alembic.ini upgrade head
uv run daftar-worker --setup-checkpoints
uv run ruff format --check .
uv run ruff check .
uv run mypy
uv run pytest --cov=daftar_api --cov=daftar_worker --cov-report=term-missing
```

Tests use real PostgreSQL. HTTP tests use request-scoped sessions nested inside a rolled-back outer
transaction; concurrency tests create uniquely identified committed rows and remove them afterward.
The suite exercises PostgreSQL row locking, `SKIP LOCKED`, leases, and event sequencing directly.

## OpenAPI and TypeScript contracts

Pydantic models are the source of truth. Regenerate and review both artifacts whenever a schema
changes:

```bash
uv run python -m daftar_api.export_openapi
pnpm install --frozen-lockfile
pnpm contracts:generate
pnpm contracts:check
```

Committed artifacts live in `packages/contracts/openapi.json` and
`packages/contracts/src/schema.ts`. Representative payloads are in
`packages/contracts/fixtures/`. Mission creation, discovery, snapshots, cancellation, plans,
approval decisions, and events are working contracts. See
[`docs/frontend-planning-handoff.md`](docs/frontend-planning-handoff.md).

## Working endpoints

- `GET /api/v1/health`
- `GET /api/v1/projects`
- `POST /api/v1/projects`
- `GET /api/v1/projects/{project_id}`
- `GET /api/v1/projects/{project_id}/agents`
- `GET /api/v1/projects/{project_id}/runs`
- `POST /api/v1/projects/{project_id}/runs` (`Idempotency-Key` required)
- `GET /api/v1/runs/{run_id}`
- `GET /api/v1/runs/{run_id}/plans`
- `GET /api/v1/runs/{run_id}/events` (SSE; `Last-Event-ID` or `after_seq`)
- `POST /api/v1/approvals/{approval_id}/decisions` (`Idempotency-Key` required)
- `POST /api/v1/runs/{run_id}/cancel`

Creating a project creates its truthful initial roster: Manager and Product Manager are idle and
enabled; Engineer and Reviewer are disabled and reported as `NOT_ACTIVATED`.

Creating a mission atomically persists `run.created` and `run.queued` plus one planning job. The
worker claims it, checkpoints validated Manager/PM output, and atomically commits a plan, tasks,
pending approval, events, state transition, and job completion. Requesting changes enqueues exactly
one revision and preserves earlier versions. See [`docs/events.md`](docs/events.md) for cursors and
[`docs/architecture.md`](docs/architecture.md) for lease/checkpoint reconciliation.

For deterministic verification without a paid provider call, run the worker tests. The production
CLI never falls back to the deterministic provider. A live smoke test is explicit and potentially
billable:

```bash
DAFTAR_RUN_LIVE_GEMINI=1 uv run pytest -m live_gemini -q
```

Without an API key it reports `NOT RUN`; standard CI never calls Gemini.

## Shared team provider routing

In the configured self-hosted team workspace, open **Team → Agents for new runs**. Manager and
Product default to direct ChatGPT planning; Engineer can select ChatGPT or the installed official
Codex app-server using the same explicitly authorized ChatGPT account. Assignments are revisioned
and pinned to new runs. Changing a selection does not rerun work, alter an existing attempt, or
publish code. Dashboard and Office use the provider/model recorded on the actual run.

Codex produces bounded, schema-validated source proposals from selected files. Its ephemeral
runtime disables host commands and connectors and confirms a restricted permission profile before
receiving source. Repository scripts run only in the separately authorized Vercel sandbox. A
proposal, passing configured checks and human acceptance remain different states. General cloud
worker hosting, parallel specialist teams and independent AI review are still unfinished; see
[`docs/AUTONOMOUS_PRODUCT.md`](docs/AUTONOMOUS_PRODUCT.md) for the current release gates.

Google subscription integration is deferred. No Antigravity OAuth workaround or paid API fallback
is enabled. Claude's operator adapter is not offered until a native subscription connection passes
its check; no live Claude account has been verified on this host.

## Subscription-first Chat and Build

Read [`docs/subscription-runtime.md`](docs/subscription-runtime.md) before connecting an account or
enabling repository writes. The local flow is:

1. Start PostgreSQL and the API with the commands above. Keep the API on `127.0.0.1`.
2. The frontend calls `POST /api/v1/runtime/session` from an allowed origin and uses the returned
   in-memory CSRF value for mutations.
3. Call `POST /api/v1/runtime/auth/start`; Daftar opens the system browser for official dynamic
   Sign in with ChatGPT. No client secret or OpenAI API key is used.
4. Fetch `/api/v1/runtime/models`, create a conversation, post a message with an idempotency key,
   and consume its returned SSE stream URL.
5. Register an existing Git root through `/api/v1/runtime/repositories`, then grant local write
   authority outside the browser:

   ```bash
   uv run python -m daftar_api.runtime_cli approve-repository <repository-uuid>
   ```

6. Create a coding session. Daftar creates a detached worktree, starts official Codex app-server
   with network and multi-agent execution disabled, persists genuine events/approvals, and exposes
   the actual final diff without committing or pushing it.

Automated tests never make subscription-consuming calls. Live verification requires the owner to
initiate OAuth and explicitly submit a request. ChatGPT-plan access depends on account eligibility,
consent, model availability, and usage limits. For strict no-credit behavior, leave “Allow apps to
use credits” disabled in ChatGPT Settings → Usage; Daftar cannot override that account setting.

Runtime endpoint groups:

- `/api/v1/runtime/session`, `/capabilities`, `/connection`, `/auth/*`, `/models`
- `/api/v1/runtime/conversations/*`, `/chat/messages/*`
- `/api/v1/runtime/repositories/*`
- `/api/v1/runtime/coding-sessions/*`, `/tool-approvals/*`, `/usage`
- `/api/v1/runtime/executors`, `/execution-recommendations`, `/execution-requests/*`

Provider-neutral execution is recommendation-first. Creating a recommendation does not start work.
The client must display the immutable task, repository, mode, limits, capability warnings, and
provider, then explicitly confirm with an `Idempotency-Key`. Existing `/coding-sessions` calls remain
the backward-compatible Codex path. See
[`docs/frontend-multi-provider-handoff.md`](docs/frontend-multi-provider-handoff.md).

The official Antigravity `agy` headless protocol is parsed and tested with a controlled fake binary,
but live launch is currently disabled: the CLI is not installed on the verification host, its
authentication state cannot be checked without an explicit run, and headless mode cannot pause for
Daftar's per-tool approvals. No Antigravity or Codex inference is performed by setup, discovery, or
routing.

The generated frontend contract and interaction guide are in
[`docs/frontend-subscription-runtime-handoff.md`](docs/frontend-subscription-runtime-handoff.md).

## Repository layout

```text
apps/                    frontend ownership boundary (Phase B parallel work)
services/api/            FastAPI package, Alembic, and PostgreSQL-backed tests
services/worker/         durable LangGraph/Gemini planning worker and tests
packages/contracts/      generated OpenAPI/TypeScript contracts and fixtures
infrastructure/          local PostgreSQL Compose stack
docs/                    architecture, product, and event entry points
```
