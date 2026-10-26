# Direct ChatGPT mission planning

Daftar's planning worker supports direct Sign in with ChatGPT (SIWC) Responses inference.
It does not invoke Codex, borrow the desktop app's credentials, scrape ChatGPT, or fall back to
API-key billing. It uses the account separately authorized through Daftar's existing local
ChatGPT connection, whose credentials remain in the operating-system credential store.

## Self-hosted workspace setup

This is an explicit operator configuration for one trusted self-hosted workspace, not a hosted
multi-tenant credential-management implementation. The owner authorizes usage of their connected
account for missions in that workspace. Another workspace needs its own authorization and worker
configuration; never route all teams through a server operator's personal subscription.

Server-only settings, stored in ignored `.env.team.local` locally:

```dotenv
DAFTAR_PLANNING_PROVIDER=chatgpt
DAFTAR_PLANNING_ACCOUNT_ID=<authorized-Daftar-runtime-account-UUID>
DAFTAR_PLANNING_WORKSPACE_ID=<authorized-Daftar-workspace-UUID>
DAFTAR_PLANNING_MODEL=<slug-from-that-account-model-catalog>
DAFTAR_LLM_TIMEOUT_SECONDS=180
```

All three selections are required with the ChatGPT provider. The worker selects that exact account,
independently of the local Chat screen's active-account picker. It claims and expires exhausted jobs
only within the selected workspace. Global/local workers must not compete for the same queue with
different provider configurations. A fully hosted release still needs persisted per-workspace provider
policy and user-scoped credential onboarding; these settings do not supply that release gate.

Initialize checkpoint tables and start the worker from the checkout:

```bash
.venv/bin/python scripts/run-team-worker.py --setup-checkpoints
.venv/bin/python scripts/run-team-worker.py --worker-id team-chatgpt-planner
```

The launcher loads ignored configuration before database/provider imports cache settings. Restart
all Daftar auth processes after upgrading: token refresh now uses a nonblocking database row lock
across processes, in addition to coroutine serialization. A competing refresh returns a typed,
retryable busy error rather than replaying a rotating refresh token or blocking the event loop.
The worker requires the same OS user and credential store as the local account connection. A remote
machine does not inherit those credentials. Do not copy a laptop's credentials into public hosting.

## Request and completion guarantees

- Use the authorized account's live model catalog; model selection is explicit, never a fallback.
- Send to `https://api.openai.com/v1/responses` with `store:false`, `stream:true`, full input context,
  and JSON output. Unsupported subscription-sharing fields such as `max_output_tokens` and
  `temperature` are omitted.
- No tools are supplied. Reasoning events never become plan text or user-visible activity.
- Accept only a completed stream and a schema-valid Manager outline/Product Manager plan. Validate
  task ordinals/dependencies through the existing domain schema before persistence.
- Partial, refused, interrupted, malformed, oversized, incomplete, rate-limited, and usage-exhausted
  responses fail explicitly. Provider error bodies and credentials are not displayed or logged.
- Bound response bytes, elapsed/read timeout, calls per attempt, and durable job retries. The normal
  worker lease heartbeat, cancellation fencing, checkpoints, revisions, and approval rules remain.
- This planner receives the mission, revision context, and bounded project/repository metadata
  captured in its checkpoint. It does not automatically inspect the linked repository source. A plan is a proposal, not evidence that code was read, changed, or tested.

## Verified locally, 26 October 2026

The existing connected account returned its live model catalog. GPT-6.1-Sol was selected for
Testing-2. Its queued Portfolio mission completed both real inference stages, persisted one valid
plan, and reached PLAN_APPROVED following the human decision. No Gemini key or Codex process was
used. This does not claim a build, repository write, PR, or deployment occurred.

The UI refreshes authoritative mission snapshots after state/plan/approval events and on SSE
reconnect, coalesces bursts, and discards stale/out-of-order refreshes after run switches. Dashboard
cards reconcile the live snapshot and resume the latest mission subscription after page reload.

Official contracts:
[SIWC model catalog and inference](https://learn.chatgpt.com/siwc/token-sharing-open-source/models-and-inference),
[preview limitations](https://learn.chatgpt.com/siwc/token-sharing-open-source/preview-limitations),
[self-hosted credentials](https://learn.chatgpt.com/siwc/token-sharing-open-source/self-hosted-vms).

Verification after the update: 184 backend/worker tests passed (the optional billable Gemini smoke
test skipped), 104 frontend tests passed, targeted snapshot sequence checks passed, and mypy, Ruff,
TypeScript, and production builds passed. Existing large frontend bundle warnings remain.
