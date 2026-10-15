# Frontend handoff: subscription runtime

Antigravity should consume the generated schema in `packages/contracts/src/schema.ts`. Do not invent
parallel fields. All routes below are under `/api/v1/runtime` and require the local API to remain on
loopback.

## Browser session and modes

Before runtime calls, `POST /session` from an allowed `Origin` with browser credentials enabled.
Keep the HttpOnly cookie and retain the returned `csrf_token` in memory only. Send
`X-Daftar-CSRF` on POST/PATCH/DELETE requests. GET and EventSource requests use the cookie plus
browser Origin. When the UI is served from `http://localhost:5173`, call the loopback-bound API as
`http://localhost:8000` (not `127.0.0.1`) so the strict SameSite cookie remains same-site. Use the
same host spelling for both UI and API during local development.

`GET /capabilities` returns explicit Chat, Plan, Build, Review, and Team availability. Render Review
and Team as unavailable; do not route them to Chat or Build. Opening any route invokes no model.

Recommended frontend routes:

- `/app/chat` and `/app/chat/:conversationId` — normal, low-overhead Chat.
- `/app/build` and `/app/build/:sessionId` — controlled Codex sessions.
- Existing mission routes remain the Plan surface.
- Review and Team should display “Coming later”.

## Connection

`GET /connection` distinguishes connected, plan-authorized, and reauthentication-required states.
`POST /auth/start` accepts `{ "account_id": null, "open_system_browser": true }`; the system browser
performs OAuth and returns to the loopback callback. Poll `/connection` after the browser reports
success. Existing account IDs can be supplied to reauthorize/switch. Disconnect with
`POST /auth/{account_id}/disconnect`. Never ask the user for `OPENAI_API_KEY`.

Fetch choices from `GET /models`. A listed model is a picker option, not an entitlement guarantee;
surface the real inference error if a turn rejects it.

## Chat

Create/list/read/rename/delete conversations with:

```text
POST   /conversations
GET    /conversations
GET    /conversations/{id}
PATCH  /conversations/{id}
DELETE /conversations/{id}
```

Send `{ "content": "Explain covering indexes" }` to
`POST /conversations/{id}/messages` with a stable `Idempotency-Key`. The response supplies user and
assistant message IDs plus `stream_url`. Open that URL with EventSource.

Chat SSE names and data:

- `chat.snapshot`: full text persisted/buffered so far;
- `chat.delta`: `{message_id, delta}`;
- `chat.heartbeat`: keepalive with no generated content;
- `chat.completed`: only terminal success;
- `chat.interrupted`: incomplete output remains visible but not successful;
- `chat.failed`: includes `error_code`;
- `chat.cancelled`: explicit user cancellation.

`chat.interrupted` with `error_code: SLOW_SUBSCRIBER` means the browser consumed events too slowly.
Reload the persisted conversation snapshot instead of treating partial text as a completed answer.

Cancel with `POST /chat/messages/{assistant_message_id}/cancel`. Disable conversation deletion while
a message is pending/streaming. Errors to handle distinctly include
`CHATGPT_AUTHORIZATION_REQUIRED`, `REAUTHENTICATION_REQUIRED`, `PLAN_USAGE_NOT_AUTHORIZED`,
`MODEL_UNAVAILABLE`, `USAGE_EXHAUSTED`, `PROVIDER_CONNECTION_LOST`, and
`PROVIDER_TEMPORARY_FAILURE`.

## Repositories and Build

`POST /repositories` registers `{ "path": "/absolute/git/root" }`. The response reports canonical
path, branch, dirty state, and `write_approved`. Registration never grants write access. Show the
exact local command from `docs/subscription-runtime.md` until `write_approved` becomes true. List and
remove registrations through `GET /repositories` and `DELETE /repositories/{id}`.

Create a controlled task with:

```json
{
  "repository_id": "afe93e77-71ce-43cc-8486-28d622f04cb3",
  "task": "Add a health-check endpoint and a test.",
  "model": "gpt-6.1-sol",
  "mode": "workspace_write"
}
```

Send it to `POST /coding-sessions`. `read_only` is also supported. Poll
`GET /coding-sessions/{id}` and subscribe to
`GET /coding-sessions/{id}/events?after_seq=N`. SSE `id` is the event sequence; on native reconnect,
`Last-Event-ID` takes precedence. Apply only events whose sequence exceeds the highest applied value.

Session states are `CREATED`, `RUNNING`, `WAITING_FOR_APPROVAL`, `COMPLETED`, `FAILED`, and
`CANCELLED`. A completed response exposes the real `diff_text`, `diff_stat`, final agent message,
workspace path, attempts, and retry count. Commands, exit codes, test evidence, edits, and failures
are in the ordered event stream; never infer activity from an animation.
The beginning of `diff_stat` is an explicit changed-file manifest covering tracked changes and
non-ignored new files. Ignored files are intentionally absent. A session fails rather than claiming
completion when its retained diff exceeds the documented safety bounds.

Coding event names:

- `coding.session_started`, `coding.file_inspected`;
- `coding.edit_proposed`, `coding.edit_applied`;
- `coding.command_started`, `coding.command_completed`;
- `coding.test_started`, `coding.test_completed`;
- `coding.approval_required`, `coding.approval_resolved`;
- `coding.agent_message_delta`;
- `coding.session_failed`, `coding.session_finished`, `coding.session_cancelled`.

Fetch real approval records from `GET /coding-sessions/{id}/approvals`. Resolve one with
`POST /tool-approvals/{approval_id}/decision` and `{ "decision": "approve" }` or `deny`. Never make
the display button auto-approve. Resolved records identify the approving local operator through
`decided_by`. Cancel one session with `POST /coding-sessions/{id}/cancel`; stop
every active local process with `POST /coding-sessions/stop-all`.

## Usage and Daftar Live

`GET /usage` returns local audit records. Show remaining allowance as `Unavailable`, not zero. Link
to ChatGPT Settings → Usage and explain the account-level credit setting. Never display a currency
estimate for plan-backed usage.

Daftar Live may map only persisted coding events. A Chat tab produces no agent event. Suggested
mapping: session started → Engineer active; approval required → waiting area; command/test/edit
events → labelled real activity; terminal failed/cancelled/finished → corresponding terminal/idle
state. Do not synthesize movement or Reviewer/Team activity.
