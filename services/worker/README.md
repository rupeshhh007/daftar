# Daftar planning worker

The worker consumes `PLAN_RUN` jobs from the existing PostgreSQL queue and runs the Manager →
Product Manager LangGraph workflow. PostgreSQL leases and tokens fence all authoritative effects.
Gemini calls occur without an open SQLAlchemy transaction; a heartbeat renews the lease in short,
independent transactions.

Initialize LangGraph's official checkpoint tables once, then start the worker:

```bash
uv run daftar-worker --setup-checkpoints
uv run daftar-worker
```

For a bounded development pass, use `uv run daftar-worker --once`. Normal worker execution always
uses Gemini and fails explicitly when `GEMINI_API_KEY` is absent or invalid. Automated tests inject
`DeterministicPlanningProvider`; it is never a runtime fallback.

On `SIGINT` or `SIGTERM`, the worker stops claiming jobs. If shutdown is requested while a model
call is in flight, its response is not published; the owned job is released if the lease remains
valid. A process crash leaves the lease to expire. A replacement worker resumes a compatible
checkpoint or rejects it if checkpoint and domain plan versions disagree.
