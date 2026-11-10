# Subscription-first local runtime

Milestone 1C adds two deliberately separate execution paths: ordinary text chat through the public
Responses API and supervised repository work through the official Codex app-server. Both use the
user-authorized ChatGPT plan credential. Daftar never reads `OPENAI_API_KEY`, never falls back to a
separately billed API account, and never interprets a model catalog entry as proof of entitlement.

The current integration follows the official documentation:

- [ChatGPT plan usage overview](https://developers.openai.com/siwc/token-sharing-open-source)
- [Registration and sign-in](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- [Accounts and sessions](https://developers.openai.com/siwc/token-sharing-open-source/profiles-and-sessions)
- [Models and inference](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
- [Codex app-server](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server)
- [Preview limitations](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)

## Local trust boundary

Run the API only on `127.0.0.1`. Runtime routes require a trusted browser origin, an HttpOnly
SameSite=Strict local-session cookie, and, for mutations, `X-Daftar-CSRF`. The bootstrap route is
itself origin checked. CORS only permits the configured frontend; it is not treated as authorization.
The OAuth callback is the sole state-changing route without the local cookie and instead requires a
short-lived, one-use OAuth state plus PKCE and OIDC nonce validation.
Bind the process to `127.0.0.1`, but use the same browser hostname for UI and API (for example,
`localhost:5173` and `localhost:8000`) so the strict cookie remains same-site.

Provider tokens are never stored in PostgreSQL or returned through OpenAPI. macOS stores the token
record in Keychain through Python `keyring`, keyed by Daftar's internal account UUID. PostgreSQL
stores only display identity, issued client ID, scopes, state, and expiry. Refreshes are serialized
per account so rotating refresh tokens cannot race. Disconnect attempts remote revocation, clears
the Keychain record even if the network cannot confirm revocation, and reports that distinction.

Daftar persists one opaque `urn:uuid:` host identifier with owner-only permissions under
`DAFTAR_RUNTIME_DATA_DIR`. It uses `dynamic_agent_client` only for initial registration and saves the
issued client ID for later sign-ins. Authorization requests use the system browser, an exact
`127.0.0.1` callback, fresh state/nonce/PKCE values, and the documented plan-use scopes.

## Chat behavior

Normal Chat performs one Responses request. It sends the selected account's OAuth bearer to
`POST https://api.openai.com/v1/responses` with `store: false` and `stream: true`. It sends bounded
local conversation history because this preview flow does not support durable
`previous_response_id` continuation. Daftar persists stable message IDs, per-conversation sequence
numbers, partial text, terminal status, and observable token usage when the provider supplies it.

Only `response.completed` marks an assistant message successful. A failed, incomplete, cancelled,
or disconnected stream remains distinguishable. Reconnecting to the same stream URL receives the
currently buffered snapshot and subsequent deltas while that API process remains alive. After an
API restart, a formerly streaming message becomes `INTERRUPTED` rather than a fabricated success.

The model list comes from `GET https://api.openai.com/v1/models` using the same OAuth token. Actual
access is proven only by a completed inference request. Usage-limit errors are not retried and never
switch providers.

## Repository and Codex isolation

Registering a repository records its canonical Git root, branch, and dirty state but grants no write
authority. A browser cannot approve a path for writes. The owner must run:

```bash
uv run python -m daftar_api.runtime_cli approve-repository <repository-uuid>
```

Writable tasks then receive a detached Git worktree beneath `DAFTAR_RUNTIME_WORKTREE_ROOT`; the main
worktree, including uncommitted files, is not changed. Daftar disables Git hooks for its own
worktree operations, rejects non-root paths, resolves canonical paths, rejects a symlink worktree
root, and verifies the resulting workspace remains beneath the configured root.

Codex starts as a child process over newline-delimited stdio JSON-RPC. It uses an isolated
`CODEX_HOME`, a minimal environment containing only the OAuth `ACCESS_TOKEN` needed by the
documented Responses provider, and these enforced defaults. Codex's shell environment policy
removes `ACCESS_TOKEN` from every model-controlled tool subprocess; it remains available only to
the app-server provider process.

- one concurrent coding session and two concurrent chat generations by default;
- multi-agent tools, goals, and hooks disabled;
- no login shell;
- read-only or workspace-write sandbox scoped to the isolated worktree;
- network access disabled;
- `unlessTrusted` approvals;
- no automatic commit, push, deploy, or task spawning;
- no automatic corrective retry (the configured ceiling is two for future explicit retry support);
- total-session and idle-process timeouts.

This is the narrow owner-authorized exception to the repository's general Milestone 1 shell ban.
It applies only to approval-gated official Codex commands in the dedicated worktree. It does not
authorize commands in the registered source checkout, automatic Git commits/pushes, deployments,
GitHub credentials, or tool network access.

Daftar handles `initialize`, `initialized`, `thread/start`, `turn/start`, streamed item events,
command/file approvals, `turn/completed`, and `turn/interrupt`. Only a completed turn produces a
completed session. The API retains the actual Git diff/stat and command/test item evidence. It does
not commit, push, merge, or apply the detached worktree back to the registered repository.
Diff evidence compares the full worktree to `HEAD`, so staged changes, modifications, deletions,
renames, and non-ignored untracked files are retained. `diff_stat` begins with an explicit status
manifest. Ignored files are intentionally excluded. Untracked symlinks, more than 500 changed files,
individual untracked files over 1 MB, or combined diff evidence over 5 MB fail the session truthfully
instead of producing incomplete review evidence.

## Usage and billing semantics

Usage records identify provider, model, operation, duration, attempts, retries, status, and reported
tokens where available. `separately_billed` is always false for these providers. Remaining plan
allowance is displayed as `Unavailable`; Daftar does not invent it. Users can inspect the supported
source of truth in ChatGPT Settings → Usage.

Omitting an API key does not by itself guarantee zero use of purchased ChatGPT credits. ChatGPT may
use credits after included allowance is exhausted only when the account-level “Allow apps to use
credits” setting is enabled. For strict subscription-only behavior, leave that setting disabled and
review automatic credit-purchase settings. Daftar cannot override or truthfully mirror those
account controls.

## Security review and limitations

- Localhost cross-origin and CSRF attacks are blocked by origin, cookie, and CSRF checks. Do not
  expose the API through a public proxy; remote pairing/authentication is not implemented.
- OAuth state, nonce, issued client identity, signature, issuer, audience, expiry, and permission
  scope are validated. Tokens are redacted from events and never logged intentionally.
- Repository text and tool output are untrusted. Codex is sandboxed, network-disabled, receives no
  inherited API/GitHub credentials, and cannot spawn child agents through Codex collaboration tools.
- Paths are canonicalized and isolated; Git hooks are disabled for Daftar-created worktree actions.
- Dangerous command/file operations pause on real app-server approval requests. The exact decision
  and event commit before an approval is released to app-server. Other unsupported server requests
  are denied.
- Cancellation durably fences queued work and terminates the owned app-server process group.
  Session and idle timeouts prevent orphan processes; `stop-all` covers queued and running sessions.
- Chat runs have a small global concurrency semaphore, allow only one active response per
  conversation, and disconnect slow SSE subscribers when their bounded queue fills. Persisted
  partial text remains available for recovery.
- Event payloads are bounded and redact common bearer/token forms. Users must still review diffs for
  application secrets before manually integrating changes.
- App-server token replacement during an already active, very long turn is not seamless in this
  revision. A token refreshed before process launch is used; an upstream authorization failure ends
  the session truthfully. Automatic mid-turn restart/resume remains follow-up work.
- Read-only Codex still runs in an isolated worktree. No remote UI-to-runner exposure is supported.
- ChatGPT conversations, memory, image generation, hosted tools, and account-chat synchronization
  are not imported. Gemini planning remains an optional separate integration after PR #4 merges.

Automated tests use mock OAuth/provider/app-server implementations. A live account connection and
subscription-consuming inference are explicit user actions and never run in CI.

This repository is currently private, and eligibility for the preview's open-source/local-app flow
has not been confirmed. Do not change repository visibility automatically. Keep the integration
labelled live-unverified until the owner confirms eligibility and explicitly initiates OAuth, one
minimal completed Responses request, and an opt-in read-only Codex turn.

## Multi-provider execution boundary

Milestone 1D-A adds durable recommendations and explicit provider confirmation without changing the
Chat path. The Antigravity implementation follows Google's official
[headless CLI documentation](https://www.antigravity.google/docs/cli/headless/) and
[installation/authentication documentation](https://www.antigravity.google/docs/cli/install/).
The documented `stream-json` output has `init`, `step_update`, and terminal `result` records. Daftar
requires a successful terminal result and rejects tool failures or permission denials even when the
process exits zero. It never uses `--dangerously-skip-permissions`.

The verification host did not have `agy` installed. The documented headless interface also does not
provide a non-consuming authentication-status probe or an interactive control channel through which
Daftar can pause and resolve tool approvals. Workspace file operations are automatically allowed in
headless mode, so read-only mode cannot be claimed as enforced. Consequently Antigravity is
truthfully exposed as unavailable and cannot be confirmed. Its bounded parser/process wrapper is
tested with a fake executable only; no live Antigravity authorization or inference was performed.
