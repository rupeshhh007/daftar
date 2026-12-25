# Free hosting foundation

## Preparing an always-running worker

Run the web service with `DAFTAR_SERVICE_ROLES=api` after a separate worker has
passed staging. Use the same Daftar release and protected database settings for
both. The worker entry point for shared planning is
`python -m daftar_worker.hosted --roles planning`. A pilot worker with already
configured execution dependencies can use `--roles pipeline`. Keep the current
workspace scope, provider vault key and repository grants. A background worker
uses paid Render compute and has no inbound HTTP endpoint.
[Render background workers](https://render.com/docs/background-workers)

1. Use a staging database and matching frontend and backend revisions. Run
   Alembic and `python -m daftar_worker.cli --setup-checkpoints` once before
   starting separate consumers. Keep one designated schema migration owner.
2. Start the worker and pass a real staging mission. Confirm it advances while
   the web process is offline. In a second run interrupt the worker during
   planning, wait for the old lease to expire, then confirm one replacement plan
   and one approval request. Record the provider used and the last event sequence.
3. Run `python -m daftar_worker.cli --queue-status` from a trusted environment
   connected to the same database. It reports ready work, delayed retries, valid
   and expired leases, and the age of the oldest ready job. Alert on growing
   queue age and sustained expired leases. An empty queue does not establish worker
   availability, so also monitor the worker service and run a staging canary.
4. Check the live release and verify the new worker is consuming before removing
   the matching queue consumer from the web service. If the cutover fails, restore
   the previous service-role setting and observe a new staging job through approval.
   Confirm schema compatibility before using a code rollback.

## Scoped pipeline option

`DAFTAR_SERVICE_ROLES=api,pipeline` runs the API and one execution process, rather than
starting separate Python processes for every queue on the small free instance. The pipeline
polls planning, source generation, isolated verification, independent review and approved
publication in order. It also serves assistant requests and maintains worker availability
heartbeats. Each underlying worker retains its own durable jobs, leases and consent checks.
An unavailable stage is never counted as successful work.

This option requires an explicit `DAFTAR_PLANNING_WORKSPACE_ID` and enabled team builds.
Source generation and execution remain restricted to that workspace. With planning provider
`workspace`, planning still uses each requesting workspace's pinned role accounts; the
execution workspace does not redirect other workspaces onto its provider connection.
Verification and publication are included only when team execution is enabled. Configure
and verify the GitHub connection, Engineer/Reviewer role accounts and isolated sandbox first.
Deploying this code alone neither transfers credentials nor enables those capabilities.

This reduces process duplication; it is not a proven capacity or always-on guarantee.
Long jobs share the execution loop. Free-service suspension and free sandbox quotas still
apply, and a real hosted build rehearsal remains required before claiming hosted readiness.

`render.yaml` declares one free Docker web service. `infrastructure/Dockerfile`
builds the team frontend and Python API together. The API and workspace-routed
planning roles are enabled by default. Source and verification workers are not enabled. `python -m daftar_worker.hosted --roles api,planning,source --migrate`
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
there is no automatic transfer. An owner can now prepare a short-lived pairing
code in **Team → Connections → Connect ChatGPT** and run the local transfer helper
below. Configuring the storage backend alone does not connect an account. Losing
the vault key requires reconnecting accounts.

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

At that checkpoint only the API role ran there, using the default credential
backend with hosted runtime routes blocked. Existing Testing-2/Portfolio data and build
workers remain local. No migration or hosted build success is implied by API readiness.
Two-account team validation, workspace transfer, hosted provider/GitHub connections
and hosted mission execution remain release work. Free idle sleep still applies.

## Verified hosted update — 4 November 2026

Deployment `dep-dbljgvmgekts738jgj30`, commit
`e33ee20bebe8e88f0a857b77d9c55a43c071e8dc`, is live. The owner's approved new
provider-vault key is stored in Render's protected environment, with the
`encrypted_database` credential backend. It was not committed or placed in
browser code. No local provider credentials or GitHub App credentials were moved.

Live HTTPS checks returned `/api/v1/health` 200, `/app/team` 200 and
`/api/v1/runtime/connection` 403, all with `Cache-Control: no-store`. The deployed
API includes workspace chat and owner-bound provider pairing. Only the API role
is enabled; these checks do not prove hosted agent execution. Automatic deploys
remain disabled, and the service remains on the free plan.

## Owner-controlled ChatGPT connection

This is a self-hosted pilot connection, following OpenAI's
[documented protected credential transfer](https://developers.openai.com/siwc/token-sharing-open-source/self-hosted-vms).
It is not a general website OAuth client or an API-key purchase. The destination
must be a Daftar runtime controlled by the same owner. Google remains deferred;
an unverified Claude account is never shown as connected.

1. Configure a new Fernet key in the destination's protected
   `DAFTAR_RUNTIME_PROVIDER_TOKEN_KEY` and set
   `DAFTAR_RUNTIME_CREDENTIAL_BACKEND=encrypted_database`. Preserve an existing
   key; replacing it makes retained credentials unreadable. Keep the API-only
   service role until the worker dependencies and workspace scope are configured.
2. Sign into the hosted workspace as its owner. In **Team → Connections**, choose
   **Connect ChatGPT → Prepare connection**. The code expires after ten minutes
   and is bound to that owner session. Creating another code invalidates the old
   one; signing out also invalidates pending pairing.
3. Stop local missions and the local worker stack before moving its selected
   connection. In the local Daftar checkout, run the exact command displayed in
   the hosted dialog. `scripts/connect-hosted-account.py` reads the code at a hidden
   prompt and checks the destination workspace before reading credentials.
4. Review the destination and type `CONNECT` only when ready. This sends the
   selected session over HTTPS. The server verifies signed retained identity
   metadata and current model access, replaces the laptop host identifier with
   its own durable identifier, and atomically stores an encrypted credential and
   workspace binding. No provider credential enters browser JavaScript.
5. After a confirmed response, the helper removes the local credential without
   revoking the transferred session. The hosted runtime owns later refreshes.
   Reconnect locally with a separate registration if both runtimes are needed.

Uploads retry idempotently within the same helper invocation. A lost response can
leave the result uncertain: local storage is preserved without confirmation, but
the server may already have accepted the account. Check the hosted account list
before retrying or reconnecting; do not run both runtimes against that session.
The owner can disconnect a managed account from Team. Disconnect prevents new
requests and retains task/check history; it cannot recall an in-flight request.

Pairing does not enable workers or copy Portfolio data, GitHub App grants or
sandbox tokens. The current worker configuration is scoped to one explicit
`DAFTAR_PLANNING_WORKSPACE_ID`, account and model. Set those non-secret identifiers
only after the owner confirms the destination, then configure repository and
sandbox access separately before enabling the applicable worker roles. A passing
pairing test is not evidence of a hosted end-to-end mission.

### Additional Chat workspaces

The API and worker read `DAFTAR_ASSISTANT_WORKSPACE_IDS` as a JSON array of workspace
UUIDs. It defaults to an empty list. In workspace provider mode each additional
workspace needs its own verified Manager connection. Chat shares the existing
queue worker and leaves build, execution and publication permissions unchanged.
Remove a UUID and restart both processes to withdraw Chat processing for that
workspace. The primary planning workspace remains included while builds are enabled.
