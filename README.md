# Daftar (दफ़्तर)

Daftar is a local-first AI engineering office. The backend persists projects and missions, queues
future planning work in PostgreSQL, and exposes replayable event streams. Milestone 1C also provides
ordinary persisted Chat and one supervised local Codex workflow using an eligible user's authorized
ChatGPT-plan usage. It never reads or falls back to `OPENAI_API_KEY`.

Mission planning on this branch remains the merged `main` behavior: new missions stay truthfully
`QUEUED`, and plan/approval routes remain `501 PHASE_B_NOT_IMPLEMENTED` until the separate Gemini
planning PR is integrated. Normal Chat does not activate mission agents.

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
- Node.js 22+ and pnpm 10 (only for regenerating TypeScript contracts)
- macOS Keychain for OAuth credential storage (the default supported development host)
- The official `codex` CLI on `PATH` for Build mode

## Local setup

```bash
cp .env.example .env
uv sync --frozen --extra dev
docker compose -f infrastructure/docker-compose.yml up -d --wait
uv run alembic -c services/api/alembic.ini upgrade head
uv run uvicorn daftar_api.main:app --reload --host 127.0.0.1 --port 8000
```

Open API documentation at <http://127.0.0.1:8000/api/docs>. Keep the service on loopback. Runtime
routes have local browser session and CSRF protection but are not safe to expose remotely; remote
pairing and user authentication are not implemented.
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
| `DAFTAR_RUNTIME_MAX_CHAT_GENERATIONS` | `2` | Maximum simultaneous plan-backed chat streams |
| `DAFTAR_RUNTIME_CHAT_SUBSCRIBER_QUEUE_SIZE` | `256` | Per-browser-stream backpressure bound |
| `DAFTAR_RUNTIME_MAX_CODING_AGENTS` | `1` | Fixed single-agent concurrency limit; other values are rejected |
| `DAFTAR_RUNTIME_SESSION_DURATION_SECONDS` | `7200` | Maximum coding-session duration |
| `DAFTAR_RUNTIME_IDLE_PROCESS_SECONDS` | `900` | Idle app-server timeout |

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

The baseline migration creates the nine blueprint tables and seeds one local workspace. Do not use
`Base.metadata.create_all()` for application setup; Alembic is the schema authority.

## Checks

Start PostgreSQL and apply migrations before running the integration tests:

```bash
uv run ruff format --check .
uv run ruff check .
uv run mypy
uv run pytest --cov=daftar_api --cov-report=term-missing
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
`packages/contracts/fixtures/`. Mission creation, discovery, snapshots, cancellation, and events are
working contracts. Plan history and approval decisions remain frozen `501` contracts.

## Working endpoints

- `GET /api/v1/health`
- `GET /api/v1/projects`
- `POST /api/v1/projects`
- `GET /api/v1/projects/{project_id}`
- `GET /api/v1/projects/{project_id}/agents`
- `GET /api/v1/projects/{project_id}/runs`
- `POST /api/v1/projects/{project_id}/runs` (`Idempotency-Key` required)
- `GET /api/v1/runs/{run_id}`
- `GET /api/v1/runs/{run_id}/events` (SSE; `Last-Event-ID` or `after_seq`)
- `POST /api/v1/runs/{run_id}/cancel`

Creating a project creates its truthful initial roster: Manager and Product Manager are idle and
enabled; Engineer and Reviewer are disabled and reported as `NOT_ACTIVATED`.

Creating a mission atomically persists `run.created` and `run.queued` events plus one durable
planning job. No worker executable consumes that job in this milestone. Queue operations are exposed
as an internal Python service for the future worker and are covered by integration tests. See
[`docs/events.md`](docs/events.md) for cursor semantics and [`docs/architecture.md`](docs/architecture.md)
for transaction and lease invariants.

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

The generated frontend contract and interaction guide are in
[`docs/frontend-subscription-runtime-handoff.md`](docs/frontend-subscription-runtime-handoff.md).

## Repository layout

```text
apps/                    frontend ownership boundary (Phase B parallel work)
services/api/            FastAPI package, Alembic, and PostgreSQL-backed tests
services/worker/         planning boundary from the merged baseline
packages/contracts/      generated OpenAPI/TypeScript contracts and fixtures
infrastructure/          local PostgreSQL Compose stack
docs/                    architecture, product, and event entry points
```
