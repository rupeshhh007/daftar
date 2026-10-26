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
switch from links to numeric codes. Production SMTP is still useful for real team delivery volume:
the provider's built-in test mail service can restrict recipients. A legacy numeric-code API remains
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
