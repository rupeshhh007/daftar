# Frontend handoff: multi-provider execution

This contract is additive to the subscription runtime. All routes are below `/api/v1/runtime` and
use the existing loopback Origin, HttpOnly cookie, and CSRF rules. Do not edit provider state in the
browser, infer availability, or treat a recommendation as authorization.

## Discovery and recommendation

`GET /executors` returns verified capability facts for `codex` and `antigravity`. Three-valued
fields matter: `authenticated: null` and `network_control_supported: null` mean unknown, not false
and not available. Display `availability_reason` and `usage_information` verbatim. Never show an
allowance number that the provider did not report.

Create a durable recommendation with:

```http
POST /api/v1/runtime/execution-recommendations
X-Daftar-CSRF: ...

{
  "repository_id": "afe93e77-71ce-43cc-8486-28d622f04cb3",
  "task": "Add an indexed project search endpoint and tests.",
  "mode": "workspace_write",
  "preferred_provider": null
}
```

The response is an `ExecutionRequestResponse` in `AWAITING_CONFIRMATION`. It contains deterministic
recommendations, limitations, the selected provider (or `null`), and a capability fingerprint.
This request starts no executor and consumes no model allowance.

## Explicit confirmation

Present one confirmation dialog containing the exact task, canonical registered repository, mode,
provider, model, no-network-tools setting, duration limit, repository-write status, and provider
limitations. Confirm using a stable key for that button action:

```http
POST /api/v1/runtime/execution-requests/{request_id}/confirm
Idempotency-Key: <stable client-generated value>
X-Daftar-CSRF: ...

{
  "provider_id": "codex",
  "model": "gpt-6.1-sol",
  "capability_fingerprint": "<fingerprint from recommendation>",
  "allow_network_tools": false,
  "max_duration_seconds": 7200
}
```

An identical retry returns the original coding session with `idempotent_replay: true`. A changed
payload or reused request returns a conflict. `STALE_CONFIRMATION` means capabilities changed;
discard the old dialog and request a new recommendation. `PROVIDER_UNAVAILABLE` and
`REPOSITORY_WRITE_NOT_APPROVED` require local setup, not an automatic fallback. No endpoint permits
network tools or blanket permission bypasses.

Cancel an unconfirmed recommendation idempotently with
`POST /execution-requests/{request_id}/cancel`. Once confirmed, cancel the resulting coding session
instead; the immutable confirmation record remains retained.

The current production launch path is Codex. Antigravity is reported truthfully but cannot be
confirmed on this host: `agy` was absent during verification, authentication cannot be checked
without an explicit run, read-only workspace enforcement is unavailable, and the headless protocol
cannot pause for Daftar tool approvals. The parser/adapter is covered by fake-CLI tests; that is not
live provider verification.

## Running, events, cancellation, and evidence

After confirmation, use the existing provider-neutral session resources:

- `GET /coding-sessions/{id}` for authoritative state and provider metadata.
- `GET /coding-sessions/{id}/events?after_seq=N` for ordered replay/SSE. Native reconnect uses
  `Last-Event-ID`, which takes precedence over the URL cursor.
- `GET /coding-sessions/{id}/approvals` and `/tool-approvals/{id}/decision` for genuine Codex tool
  approvals. Never auto-approve.
- `POST /coding-sessions/{id}/cancel` to request cancellation.
- `GET /coding-sessions/{id}/evidence` for the retained Git evidence and deterministic review gates.

Render `provider_id` and `provider_version`; do not infer them from a model name. A zero process exit
is not a success contract. Only the persisted session state and terminal event are authoritative.
`evidence_complete: false` means the UI must warn that review material is incomplete. Human review
always remains `pending` in this milestone; no AI reviewer is launched automatically.

## Explicit sequential handoff

`POST /coding-sessions/{source_id}/handoff-recommendations` is allowed only after the source session
is terminal. It creates another `AWAITING_CONFIRMATION` request with `parent_session_id`; it does not
launch or copy changes. Display the prior provider, failure, final message, diff/evidence, and tests,
then use the normal confirmation endpoint. The prior isolated workspace remains reviewable.

There is no automatic fallback. If Antigravity is unavailable, the handoff response has no
compatible recommendation and the UI should offer a manual continuation path. Never imply that
partial work moved to a new workspace when it did not.

## UI states to handle

- no compatible executor;
- provider installed but authentication unknown;
- repository write approval required;
- awaiting confirmation;
- stale confirmation;
- repository concurrency conflict;
- running / waiting for approval / cancelled / failed / completed;
- provider authentication, permission, timeout, and usage-exhaustion failures;
- incomplete evidence;
- terminal source with no safe handoff target.

Use generated types from `packages/contracts/src/schema.ts`. Do not add frontend-only provider
capabilities, activity, costs, quota balances, test results, or success states.
