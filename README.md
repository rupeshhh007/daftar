# Daftar (दफ़्तर)

Daftar is a local-first AI engineering office. This branch contains Milestone 1A: the PostgreSQL
schema, FastAPI foundation, and frozen v1 contracts. It does **not** run agents, call Gemini, stream
events, modify repositories, or provide the frontend. Contract-only Phase B routes return a
structured `501 PHASE_B_NOT_IMPLEMENTED` response.

## Prerequisites

- Python 3.12 or 3.13 and [uv](https://docs.astral.sh/uv/)
- Docker with Compose v2
- Node.js 22+ and pnpm 10 (only for regenerating TypeScript contracts)

## Local setup

```bash
cp .env.example .env
uv sync --frozen --extra dev
docker compose -f infrastructure/docker-compose.yml up -d --wait
uv run alembic -c services/api/alembic.ini upgrade head
uv run uvicorn daftar_api.main:app --reload --host 127.0.0.1 --port 8000
```

Open API documentation at <http://127.0.0.1:8000/api/docs>. The service intentionally binds to
loopback in the documented command because Milestone 1 has no authentication.

Configuration is read from `.env` using the `DAFTAR_` prefix:

| Variable | Default | Purpose |
| --- | --- | --- |
| `DAFTAR_DATABASE_URL` | `postgresql+psycopg://daftar:daftar@localhost:5432/daftar` | SQLAlchemy connection URL |
| `DAFTAR_LOG_LEVEL` | `INFO` | Application logging level |
| `DAFTAR_CORS_ORIGINS` | `["http://localhost:5173"]` | JSON array of allowed browser origins |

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

Tests override FastAPI's database dependency and wrap each test in a rolled-back transaction, so
test projects and agents do not persist. Migration tests inspect the real PostgreSQL schema.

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
`packages/contracts/fixtures/`. Phase B endpoints are included to freeze their request and response
shapes, but currently return `501` by design.

## Working Phase A endpoints

- `GET /api/v1/health`
- `GET /api/v1/projects`
- `POST /api/v1/projects`
- `GET /api/v1/projects/{project_id}`
- `GET /api/v1/projects/{project_id}/agents`

Creating a project creates its truthful initial roster: Manager and Product Manager are idle and
enabled; Engineer and Reviewer are disabled and reported as `NOT_ACTIVATED`.

## Repository layout

```text
apps/                    frontend ownership boundary (Phase B parallel work)
services/api/            FastAPI package, Alembic, and PostgreSQL-backed tests
services/worker/         Phase B boundary; no simulated worker
packages/contracts/      generated OpenAPI/TypeScript contracts and fixtures
infrastructure/          local PostgreSQL Compose stack
docs/                    architecture, product, and event entry points
```
