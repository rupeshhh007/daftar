# Team accounts and workspace access

Daftar has explicit `local` and `hosted` modes. Local mode retains the trusted, loopback-only
subscription runner. Hosted mode requires verified individual sign-in and database-backed
workspace membership. It rejects every `/api/v1/runtime/*` route, including the OAuth callback,
and does not run local execution recovery at startup. It is not yet a hosted execution service.

## Sign-in

Supabase Auth sends its default sign-in email. Daftar supplies an explicit callback URL and a
server-generated S256 PKCE challenge. A short-lived HttpOnly, Secure, SameSite=Lax nonce cookie
binds the callback to the browser that requested it. The API exchanges the one-time auth code with
the server-held verifier, checks the confirmed email and provider user ID, and consumes/scrubs the
attempt before creating a session. User-editable metadata never grants a role. Provider access and
refresh tokens are discarded; neither they nor the PKCE verifier enter browser JavaScript.

Daftar creates its own random, HttpOnly, Secure, SameSite=Strict session cookie. PostgreSQL retains
only the SHA-256 session-token hash, CSRF value, expiry, user ID, and revocation state. The API access
logger strips callback query parameters; production proxy logs must do the same. The callback uses
`Referrer-Policy: no-referrer`. A failed, expired, wrong-browser, or reused callback returns to sign-in
with a generic error, never with provider tokens or raw provider errors.

The default Daftar session expires after 12 hours. Sessions do not silently renew from Supabase.
Signing out revokes the current Daftar session; “Sign out all sessions” revokes the user's Daftar
sessions across browsers. These actions do not sign the user out of other applications using the
same Supabase project. Likewise, revoking a Supabase session does not revoke an already-issued
Daftar session: remove the workspace membership for immediate resource access revocation, or revoke
Daftar sessions. At most ten active Daftar sessions are retained per account.

GitHub sign-in checks the Supabase Auth service with a short timeout before
issuing a new browser nonce. During an identity outage the browser stays on
Daftar and displays a retryable error. A failed availability check preserves an earlier
in-flight sign-in. Monitor this handoff separately from Render's database-backed
health check. For a release check, complete GitHub sign-in from a clean browser
and verify the workspace opens after the callback. Repeat with the verified
email on an invitation in an independent browser session, then remove access
and check that the existing mission and event stream are no longer available.

The browser receives no provider token or service-role key. Its CSRF value stays in memory. Only
the workspace-selection preference and an account-change notification timestamp go in localStorage.
Workspace changes remount project/office state. A 401 clears protected UI and in-memory credentials;
session expiry, window focus, and cross-tab account changes reconcile the account.

## Configure the existing Supabase project

Use an active publishable key. No service-role key, database password, signing secret, new project,
or remote database migration is needed for this identity integration. Daftar's domain tables remain
in its separately configured PostgreSQL database.

Add the exact Daftar callback to **Authentication → URL Configuration → Redirect URLs**. For this
local setup it is `http://localhost:8002/api/v1/auth/callback`. Keep the existing Site URL and other
applications' redirects unchanged. Daftar passes its callback explicitly on every new email request.
Old emails still target their original redirect and must not be reused.

No email template edit or custom SMTP is required for this default magic-link flow. The current
Supabase dashboard restricts template editing without custom SMTP; do not require SMTP merely to
switch from links to numeric codes. Custom SMTP is required for normal team email delivery: the built-in test mail service restricts
recipients and volume. See the delivery section below. A legacy numeric-code API remains
available for explicitly configured OTP templates, but the UI uses email links by default.

Server configuration, stored outside Git:

```dotenv
DAFTAR_DEPLOYMENT_MODE=hosted
DAFTAR_SUPABASE_URL=https://<project-ref>.supabase.co
DAFTAR_SUPABASE_PUBLISHABLE_KEY=<publishable-key>
DAFTAR_AUTH_COOKIE_SECURE=true
DAFTAR_AUTH_SESSION_SECONDS=43200
DAFTAR_AUTH_CALLBACK_URL=https://your-daftar-domain/api/v1/auth/callback
DAFTAR_WEB_APP_URL=https://your-daftar-domain
DAFTAR_CORS_ORIGINS=["https://your-daftar-domain"]
DAFTAR_DATABASE_URL=<private-postgresql-connection-url>
```

Apply Alembic migrations to Daftar's database and use the fail-closed hosted entry point:

```bash
uv run alembic -c services/api/alembic.ini upgrade head
uv run uvicorn daftar_api.main:create_hosted_app --factory --host 0.0.0.0 --port 8000
```

The factory refuses local mode. Hosted settings reject missing provider configuration, non-HTTPS
identity URLs, and insecure cookies. Serve the frontend and `/api` on the same HTTPS origin, routing
API requests to FastAPI. Build the frontend with `VITE_TEAM_MODE=true`; leave `VITE_API_URL` unset
for `/api/v1`, or set a same-site API base. Never publish `DAFTAR_*` server settings as `VITE_*`.
Do not put the local runner behind this public API. Trust forwarded client IPs only from the known
reverse proxy, so the server-side sign-in rate limiter sees real clients rather than forged headers.

For this development checkout, `.env.team.local` is ignored by Git and has mode 0600. The team API
runs on loopback port 8002 and the team frontend on localhost port 5175. Existing local-mode
5173/8000 and integration 5174/8001 processes are not replaced. This is not an online deployment.

## Workspace permissions

- A signed-in user explicitly creates a workspace and becomes its owner. Existing local projects
  remain in the seeded local workspace; sign-up does not claim them.
- Owners create/revoke member invitations and remove members. Members can use projects and mission
  decisions, but cannot manage invitations or remove other people. The owner cannot be removed or
  leave without a future ownership-transfer flow.
- Invitations are bound to a verified email and expire after seven days. Only their hashes are
  stored. Raw links are returned once and copied by the owner; Daftar does not send invitation mail.
  Link tokens use the URL fragment so they are absent from server access logs and referrers.
- Reissuing an invitation invalidates old unused links. Acceptance is idempotent for a current
  member. A removed member cannot rejoin using an already-accepted link.
- Project lists and creation use `X-Daftar-Workspace`; project/run/approval routes derive their
  workspace from persisted relationships and check membership independently of that header.
- Unknown resources and inaccessible resources return 404. Mutation requests require an allowed
  Origin and session CSRF value. Hosted API responses use `Cache-Control: no-store`.
- SSE checks the current session and membership before every replay batch/poll, closing when access
  expires or is revoked. It does not hold a database connection for the lifetime of a stream.

## Verification and remaining work

Automated tests exercise separate owner/member/outsider clients against PostgreSQL, including
project/run/event isolation, member removal, invitation expiry/revocation/reissue/email binding,
CSRF, session revocation, rate limits, and the local-runtime boundary. Provider protocol tests use
HTTP transport fixtures, not real email recipients. UI tests cover email-link sign-in, first workspace,
invitation links, owner controls, mode mismatch, and session expiration. Existing local-mode suites
remain enabled.

Still required before calling this a public team release: actual completed email-link sign-in with two
accounts, shared production database/API/web hosting, GitHub App integration, isolated hosted
execution, and the complete review/PR flow described in `PRODUCT_ROADMAP.md`.

Provider references: [Supabase email OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless)
and [Auth REST contract](https://github.com/supabase/auth/blob/master/openapi.yaml).

## GitHub sign-in without an email sender

GitHub sign-in is a separate identity integration from the future repository GitHub App. It requests
no repository scopes, stores no GitHub access/refresh token, and does not connect a repository.
The same server-held PKCE verifier and browser nonce protect the callback. The exchanged Supabase
user must have a confirmed email and a GitHub identity; user metadata never grants permissions.
The saved invitation destination survives the redirect. Callback attempts are single use and their
verifiers are scrubbed before exchange, including when the provider rejects the exchange.

1. Register a **GitHub OAuth App** for sign-in (not a GitHub App with repository permissions).
   Use the Supabase project callback as its Authorization callback URL:
   `https://hmdwgqoidvsgzaujhojr.supabase.co/auth/v1/callback` for the selected project.
2. In Supabase **Authentication → Sign In / Providers → GitHub**, enable the provider and enter
   that OAuth App's client ID and secret. Enter secrets directly in the dashboard, not chat or Git.
   Keep existing email confirmation and other applications' settings intact.
3. Set `DAFTAR_AUTH_GITHUB_ENABLED=true` in the ignored server configuration and restart the API.
   `/api/v1/auth/options` controls whether the frontend offers the button. The flag is false by
   default; no unconfigured GitHub button is shown. The hosted API and exact Daftar callback from
   the existing redirect allowlist are still required.
4. Test **Continue with GitHub** in the same browser through to a real Daftar session, then create
   a workspace and invite a second account. Authorizing login is distinct from giving repository
   access. Recheck the existing Recall sign-in after changing its shared identity project.

Official setup: [Supabase GitHub sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-github).

## Email delivery and retry behavior

The selected project returned `over_email_send_rate_limit` during real sign-in testing. Its default
sender is limited to **two emails per hour per project** and only allows project-team recipients.
That service cannot support normal hackathon-team sign-in. This is a provider delivery restriction,
not a missing redirect: the exact localhost Daftar callback has been inspected in the allowlist.

Daftar distinguishes the email-service limit from other throttles, exposes a bounded `Retry-After`,
and disables email resend during the displayed countdown. The countdown survives a page reload
in sessionStorage, containing only a timestamp. GitHub sign-in and checking an already-delivered
link remain available during an email cooldown. Server-side rate limits remain authoritative.
A failed resend removes only its new attempt and leaves the previously delivered link/verifier
usable; a successful resend replaces the earlier browser attempt.

Chosen production sender: **Resend SMTP**. It requires a verified domain, which the owner does not
yet have. No Resend account, domain purchase, sending key, SMTP credential, or paid service was
created. When a domain is available, verify a sending subdomain with Resend, then configure SMTP
in Supabase with host `smtp.resend.com`, port `465`, username `resend`, and a sending API key as the
password. Choose a From address on that verified domain. Keep click tracking disabled for auth
links and test delivery to two unrelated teammates before raising sending limits.

References: [Supabase SMTP requirements](https://supabase.com/docs/guides/auth/auth-smtp),
[rate limits](https://supabase.com/docs/guides/auth/rate-limits),
[Resend SMTP setup](https://resend.com/docs/send-with-supabase-smtp).

### Diagnosing a rejected GitHub callback

A real consent attempt left open too long returned `bad_oauth_state` / “OAuth state has expired”
to the shared project's default Recall Site URL. Start a fresh flow from Daftar; do not change the
other application's Site URL or reuse an old provider callback.

Subsequent fresh attempts reached Daftar's exact callback with the browser-binding cookie present,
but Supabase rejected the upstream GitHub token exchange with `incorrect_client_credentials`.
The registered OAuth App's public Client ID was compared with the Supabase field and matched.
Replace the Client Secret with the full newly generated value directly in Supabase. A masked
secret ending, secret label, unrelated app secret, or revoked secret cannot authenticate the app.
Daftar does not need that secret in its own environment or frontend.

The callback logs only whether a provider error, auth code, and browser cookie were present. It
never logs their values. The UI offers a fresh sign-in attempt without misclassifying every
provider failure as an email-link error. A valid account session takes precedence over a stale
`signin=failed` query parameter.

Live verification: after the owner replaced the rejected client secret in Supabase, GitHub sign-in
completed the real PKCE exchange, created a Daftar user and revocable session, and opened the
Create workspace screen in the same browser with no rendering errors. No workspace or project
was created as a fixture. A real second-account workspace/invitation rehearsal is still required.

## Planning worker

Direct ChatGPT plan inference is available for an explicitly selected self-hosted workspace.
See [chatgpt-planning.md](chatgpt-planning.md). It is separate from Supabase/GitHub identity sign-in
and from the local Codex Build executor. The API does not run planning in request handlers.

## Team usability update — November 2026

Signed-in invitees can preview a valid email-bound invitation before accepting it. The preview
returns only the workspace name, expiration and whether that recipient is already a member.
It does not create membership, consume the link or reveal a workspace to another email.
Expired, revoked and superseded links fail, and an accepted link cannot re-add a removed member.
Tokens remain in the URL fragment and request body, never query strings or local storage.

The Team page defaults to People; GitHub and agent providers are in Connections. Team lists
refresh every five seconds and on window focus. Mutation responses and background reads are
fenced on workspace changes, including newly created invitation links. Owners review member
removal or invite revocation in a native dialog; members can leave and refresh their workspace
list. The API still prevents owner removal and releases task ownership when a member leaves.

The supported sign-in destination for a deep app URL is `/app`; invitation links retain `/join#…`.
This fixes expired-session sign-in from Office URLs without widening the server redirect allowlist.
No invitation email is sent automatically: the owner creates and shares the email-bound link.

For an already configured local workspace, `.venv/bin/python scripts/run-team.py` starts the API,
frontend and all three existing worker processes together. `--roles api,web` starts only the UI/API.
The supervisor loads server secrets only inside the API/worker processes, exposes public frontend
configuration only, refuses occupied ports and stops the requested stack if a child exits. The
existing ignored configuration, provider grants and source/publication approvals still apply.
