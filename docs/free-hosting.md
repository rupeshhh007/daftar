# Free hosting foundation

`render.yaml` declares one free Docker web service. `infrastructure/Dockerfile`
builds the team frontend and Python API together. Only the API role is enabled by
default. `python -m daftar_worker.hosted --roles api,planning,source --migrate`
also supervises the selected real queue workers; a requested worker exiting stops
the service. Shutdown signals reach each process group. Migrations run before
startup, and unknown API routes never fall back to successful HTML pages.

The dedicated Neon project `daftar-team` is on the Free plan. Its database is
separate from Recall and from the local workspace. Initializing its schema does
not migrate local workspaces, sessions, GitHub grants or provider credentials.
Keep database connection strings and every `DAFTAR_*` secret on the server.

For headless hosting, `DAFTAR_RUNTIME_CREDENTIAL_BACKEND=encrypted_database`
requires a Fernet key in `DAFTAR_RUNTIME_PROVIDER_TOKEN_KEY`. Credentials are
encrypted and bound to an account ID. The existing local default is OS keyring;
there is no automatic transfer. Hosted provider onboarding still needs an
explicit authorized connection flow; configuring the storage backend alone does
not connect an account. Losing the vault key requires reconnecting accounts.

Free Render web services sleep while idle. They cannot guarantee continuous
background work, and this Blueprint does not create a paid background worker.
Local Docker verification needs a separately running trusted worker; this image
does not expose Docker or enable nested privileged execution. Cloud verification
requires a configured supported sandbox and explicit source-sharing consent.

## Verified hosted API — 30 October 2026

The free service [daftar-team](https://daftar-team.onrender.com/app) is live in the
approved Render My Workspace: service `srv-dbi9mevlk1mc73fm81bg`, Singapore region,
deployment `dep-dbi9poqfngtc73cmv1jg`, commit `efd5b07801aef391a01cd4cc705b2877c9b3cacc`.
Automatic deployment remains disabled. The HTTP readiness path is `/api/v1/health`.
The Neon schema is at migration `3dce4f9543ba`. The approved database connection
is stored only in protected Render environment configuration.

Live HTTPS checks returned health 200, frontend 200, missing assets/API 404, and
local runtime 403. GitHub sign-in completed at the new hosted callback and returned
to authenticated workspace creation. Supabase retains Recall's Site URL and prior
redirects, with only the exact hosted callback added to its allowlist.

Only the API role runs there. It holds no local provider or GitHub App credentials;
the Blueprint uses the default credential backend with hosted runtime routes blocked.
Before enabling hosted provider workers, configure the explicit encrypted vault
and an authorized onboarding flow. Existing Testing-2/Portfolio data and build
workers remain local. No migration or hosted build success is implied by API readiness.
Two-account team validation, workspace transfer, hosted provider/GitHub connections
and hosted mission execution remain release work. Free idle sleep still applies.
