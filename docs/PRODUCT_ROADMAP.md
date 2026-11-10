# Daftar: path to a usable team release

Updated 30 October 2026. This is an implementation plan, not a claim that the release is ready.

The expanded multi-provider, coordinated-agent release plan is in
[AUTONOMOUS_PRODUCT.md](AUTONOMOUS_PRODUCT.md). The Office now projects actual engineering and
automated verification work, with live lease checks and event-triggered/periodic reconciliation.
Parallel engineering specialists are implemented and live verified. Google is deferred; Claude
account verification and hosted provider onboarding remain pending.

## Who it serves

Hackathon teams working in a shared online workspace with individual accounts. The first connected
GitHub repository is the owner-selected Portfolio repository. The core job is to turn a brief into reviewed, tested changes
without losing decisions, context, or ownership between teammates. The office is a second view of
the same real work, not a simulated team.

Position Daftar as the shared workbench between a team's idea and its pull request: visible plans,
human decisions, isolated execution, and retained evidence. Do not sell autonomous shipping or
provider capacity the product cannot verify.

## Current release status

- The themed dashboard, separate office window, persisted projects/missions, approvals, and local
  Chat/Build are integrated. Approving a plan does not launch a build or ship software.
- Verified GitHub sign-in, users, workspaces, invitations, tenancy, revocation, and scoped SSE exist.
  One real account completed sign-in; the two-account workspace rehearsal is pending.
- GitHub App connection, repository sharing, branches, and commit-pinned file browsing are
  implemented and tested. The App is registered and its server credentials are configured;
  live GitHub authorization succeeded. Selected-repository installation, project linking with explicit sharing consent, and root/text
  browsing were verified live for the owner account. Sign-in's OAuth App grants no repository access.
- A bounded isolated Node-checks worker and UI are implemented and activated for Testing-2.
  The approved Portfolio patch passed real isolated dependency installation, lint and build.
  The owner-approved six-file patch was published by Daftar as Portfolio draft PR #3;
  its full tree matched the approved patch and it remains unmerged.
  Hosted worker connections and the two-account release rehearsal remain incomplete. This is not
  a complete public production release.
- A real two-task Portfolio mission ran independent Codex specialists concurrently, integrated
  their separate file scopes, passed lint/build and three-width root-route browser checks, and
  received an independent PASS. All seven criteria show reviewed by agent. Its owner-only final
  draft-PR screen is ready; no PR was created for that rehearsal. See
  [parallel-specialists.md](parallel-specialists.md) for exact retained IDs and limits.
- The headless hosting image passes local startup smoke tests; supervisor role/lifecycle tests pass.
  The [free hosted API](https://daftar-team.onrender.com/app) is live with a separate initialized
  Neon Free database. HTTPS readiness, routing guards, and GitHub sign-in were verified live.
  Online provider/GitHub App connections, migration of the local workspace and hosted multi-user
  validation remain unfinished. Current real execution uses the running workers and Docker
  Desktop on the owner's Mac. See [free-hosting.md](free-hosting.md).

## Release infrastructure constraint

The owner selected **free tiers only** on 26 October 2026. Do not provision paid services or enable
usage billing. The connected Vercel account can be evaluated for a separate Daftar project and
quota-limited Sandbox execution; current Hobby Sandbox quotas pause creation rather than billing
overage. Verify account eligibility and quota before provisioning. A free deployment is a bounded
team pilot, not a promise of always-on service or unlimited builds. Keep the existing portfolio and
Recall deployments independent. The new Neon Free database is initialized for the live API;
no local workspaces or provider/GitHub credentials have been moved to it. Hosted workers are not
connected. Publication permissions are
configured only on the selected Portfolio installation. The local team's independent Sandbox credential is configured securely.

## Direct ChatGPT planning — implemented and live verified

The owner chose their normal ChatGPT plan connection for planning. The worker now uses direct SIWC
Responses inference, without Codex or Gemini/API-key fallback, with explicit account/model and a
single authorized workspace. Its OS-protected credentials are not shared with unrelated workspaces.
The real Portfolio mission generated a valid plan and reached PLAN_APPROVED after the human decision.
See [chatgpt-planning.md](chatgpt-planning.md) for setup, verified boundaries, and deployment limits.
The dashboard, mission, and office now refresh snapshots on real state/approval events and reconnect;
stale responses cannot overwrite newer state. Hosted per-user/provider onboarding remains required.

## Dependency order

### 1. Integrate the actual working foundation — implemented; live-provider rehearsal pending

Combine planning, execution, and the finished UI in one branch. Verify real PostgreSQL migrations,
worker restart/revision/cancellation, event replay, contracts, frontend tests, and production build.
Add an explicit approved-mission handoff to Build with server-selected plan/task context. Keep tool
approval, isolated worktrees, and human review. No automatic model run on navigation.

Acceptance: a real mission can persist a proposal, be revised and approved, then supply its exact
approved context to an explicitly launched coding session. Automated tests use injected providers;
live provider verification is recorded separately.

Implemented on `codex/reference-ui-redesign`: both existing backend branches integrated; approved
missions open Build with the persisted plan, tasks, and acceptance criteria resolved server-side;
coding sessions retain source mission/plan IDs; pending, missing, and stale plans cannot use the
handoff. Navigation never launches a coding session. Approval retries now serialize timestamps
consistently across database timezones. The Gemini adapter sends the Pydantic JSON schema directly.

Verification: backend/worker integration suite against a separate PostgreSQL database; full web and
office tests; TypeScript, mypy, Ruff, generated contracts, production build, migration
upgrade/downgrade, and Alembic drift checks. Browser inspection confirms missing-mission handoff
failure disables launch. No live Gemini generation, live Codex build, GitHub publication, or hosted
team rehearsal is claimed. The existing Vite bundle-size and React test `act` warnings remain.

### 2. Shared identity and tenancy — implemented; live sign-in/deployment verification pending

Select a supported identity provider and a hosting project. Implement users, workspaces,
memberships, owner/member roles, invitations, session revocation, and project-level authorization
before exposing project or event routes. Apply the same scope to SSE, artifacts, approvals, jobs,
and office windows. Keep hosted and local-runner modes explicit.

Acceptance: two accounts collaborate in one workspace; an unrelated account cannot read, stream,
mutate, infer IDs, or approve its work. Expired invitations and removed memberships fail safely.

Implemented verified Supabase email-link identity with server-side PKCE, hashed and revocable Daftar sessions, CSRF,
workspace creation/switching, owner/member permissions, expiring email-bound invitation links,
member removal, scoped project/mission/approval routes, and access revalidation during SSE replay.
The frontend has account, first-workspace, and team screens. Hosted mode disables all local-runtime
routes and recovery; its startup factory fails closed on local configuration. Existing local data
is not assigned to newly signed-in users. See [team-auth.md](team-auth.md) for setup and boundaries.

The owner selected an existing Supabase project. Its project identity and publishable key were
retrieved successfully; only ignored local server configuration stores the key. Daftar domain migrations were applied only to local PostgreSQL. Existing Supabase app tables
and email templates are unchanged; the owner added Daftar’s callback to the redirect allowlist.
The callback allowlist was inspected in the signed-in dashboard. Real email sends were rejected
by Supabase with `over_email_send_rate_limit`; its built-in sender is not suitable for team delivery.
Resend was selected, but its required verified domain is not yet available. An opt-in GitHub
sign-in path now uses the same browser-bound PKCE callback, verifies the confirmed identity, and
discards provider tokens; GitHub provider registration/configuration is now verified through Supabase’s provider settings,
and the local API advertises the enabled button. The owner completed the GitHub authorization click. The first attempt expired at the provider;
fresh attempts reached Daftar with the nonce cookie present but Supabase reported GitHub
`incorrect_client_credentials`. After the owner replaced the secret directly in Supabase, a fresh
live GitHub attempt completed its PKCE exchange (HTTP 200), created one real Daftar user/session,
and returned to the Create workspace screen without browser rendering errors. No workspace was
seeded on the owner’s behalf. The two-account workspace rehearsal is still pending. It grants no repository permissions. Email retries now honor bounded cooldowns
and a failed resend preserves a prior delivered link.
The two-account browser rehearsal is still pending; automated tests use explicit provider fixtures.
The auth update passed 149 backend/worker tests (one billable live-provider test skipped),
91 frontend tests, type checks, lint, and the production build. Its migration passed upgrade,
downgrade/re-upgrade on the isolated test database and was applied to the local team database.
The owner completed GitHub OAuth registration and entered the client secret directly in Supabase.
A live browser attempt reached GitHub’s consent screen with read-only email access and no repository
scopes. The owner authorized the app and corrected the upstream secret; live GitHub sign-in completed
successfully. No client secret or repository grant is stored in Daftar.

### 3. GitHub connection and project onboarding — read-only slice implemented; owner flow verified; member rehearsal pending

Owners authorize a separate GitHub App and explicitly select/share a repository with their
workspace. Members browse only linked projects. Tokens are encrypted server-side, callbacks are
single use and bound to a live owner session, refresh is serialized, and every browse revalidates
active installation, selected repository, user access, and numeric identity. Branch selection and
commit-pinned file navigation replace the old reference list in hosted project Files. Disconnect
clears credentials, attempts, and project links. No repository writes occur.

The registered App requests Contents read-only plus mandatory Metadata read-only. The owner
entered its credentials via the hidden local setup helper; the restarted API and live Team page
now detect the configuration. A real GitHub authorization completed and returned to Daftar, which
displays the connected account. The owner installed it for the portfolio repository and approved sharing it with Testing-2.
The persisted Portfolio project now lists real main-branch files and previews README.md.
The member-account rehearsal remains pending. See [github-repositories.md](github-repositories.md). Automated provider
fixtures do not count as live verification. The callback migration passed drift and isolated
rollback/re-upgrade checks and was applied to the local team database. Tests cover owner/member/
outsider access, ciphertext, replay/logout, removed selection, suspension, path validation, concurrent
refresh, and disconnect during authorization. UI checks include sharing consent and stale responses.

Webhook delivery is not accepted in this read-only slice. Add verified signatures and delivery
deduplication when push/PR notifications are introduced; live reads currently enforce access changes.
Hosted execution and publication remain separate release gates.

### 4. Hosted execution and review

Implemented first slice: workspace-scoped source proposals from a pinned GitHub commit using direct
ChatGPT inference, a durable queue/leases, explicit owner launch, cancellation, diff review and patch
download. Live Portfolio generation, patch integrity and isolated lint/build were verified on
26 October. Real build and verification events reach the shared mission journal. The UI reports
actual command outcomes and tests not configured when the repository has no test script. The
repository is unchanged. See [team-builds.md](team-builds.md). Browser acceptance, Codex
implementation and publication remain separate release gates.

Introduce an isolated runner boundary with per-job workspaces, scoped credentials, bounded
network/tool policies, resource/time limits, cancellation, recovery, and artifact retention. Keep
model/provider authorization per user or explicit workspace policy. Add a durable execution queue
and idempotent launch. Link missions, tasks, coding attempts, test evidence, and review outcomes.

Acceptance: concurrent team jobs cannot read each other's workspace or credentials. Restart and
retry do not duplicate launch/publication. A successful process exit alone never marks work verified.

Task/criterion tracking now connects the approved plan to proposal evidence. The worker must report
all criteria as proposed or not addressed, linked to actual changed files. The mission Tasks tab
supports persisted owner verification/reopening with evidence, reviewer identity, concurrency checks
and real task.updated events. Model self-reports never create verified ticks. New attempts invalidate
the previous attempt's progress. Existing patch history remains unassessed until reviewed.

Human task ownership and discussions are implemented in team mode: owners assign members, members
claim/release their own tasks, and teammates post persisted, paginated comments. Membership removal
releases tasks; assignment conflicts and comment retries are handled without fake completion.
See [team-tasks.md](team-tasks.md). Two-account live rehearsal remains a release gate.

The intended division remains ChatGPT for planning and Codex for implementation. The official local
Codex app-server adapter already exists with approvals and restricted worktrees; it remains disabled
for hosted accounts. Do not expose that local process to team browsers. A team execution worker needs
an isolated remote environment, server-side credential brokering, bounded commands, durable logs,
cancellation/recovery and task-specific evidence before automatic completion can be enabled.
The owner authorized the Vercel connector for the existing team. Hobby billing was verified against
the authenticated account and matching default team. A dedicated `daftar` project was created
(`prj_iw43QJh1fIfgSZsq4K6rc1GMf6Dx`). A real one-vCPU, 2 GB, non-persistent sandbox with a two-minute
limit and no outbound domains passed a Node/filesystem/network-block smoke check, then was stopped.
No private repository source was sent in that infrastructure check. This proves infrastructure access
through the connector; it does not provision Daftar's own persistent execution credential. The Node verification pipeline is now
implemented: see [team-verification.md](team-verification.md). It retains command IDs, exit codes/logs,
separates dependency-only network access from source execution, checks Hobby eligibility, and handles
cancel/recovery without replay. The owner configured the server token and approved the pinned
Portfolio source transfer. Its real npm dependency installation, lint and build passed with retained
logs and exit codes; no test script exists. Configured scripts do not substitute for browser
acceptance criteria. The API, database and worker still run locally.

A durable bounded mission controller is now implemented, including automatic isolated checks and
cumulative repair attempts. A live two-attempt Portfolio run completed; both lint/build checks
passed but 13 criteria remained unaddressed, correctly stopping for input. Responsive browser
capture and private in-mission evidence are implemented; live browser validation is tracked in
[mission-autopilot.md](mission-autopilot.md). This still uses ChatGPT source generation, not the
remote Codex execution agent. No automatic acceptance ticks or publication are implied.

### 5. Finish the Git review loop

Draft-PR publication is implemented with an immutable owner preview, exact patch/check/description
approval, a durable queue, dedicated branch, retry reconciliation, cancellation fencing and retained
PR link. No merge or deploy operation is implemented. The owner approved the App defaults and selected-installation update. Live Portfolio draft PR #3
was created through Daftar and its entire Git tree independently matched the approved patch. See
[github-publication.md](github-publication.md).

Show changed files and test results, allow human approval of a specific immutable diff/base commit,
then create a branch and draft PR through a separately scoped publication action. Never publish on
plan approval. Handle branch movement, rejected pushes, PR creation retries, and revoked access.
Retain the PR link and review state in the mission. Merge/deploy stay separate explicit actions.

Acceptance: approved changes become one reviewable PR with source mission and actual test evidence;
retry does not create extra branches/PRs; changed diff invalidates the previous publication decision.

### 6. Team hackathon workflow

Task owners and comments are implemented. Add mentions, decision history, presence based on actual sessions, milestone
and deadline views, notifications, searchable activity, and a demo handoff containing setup, known
issues, PRs, and verified results. Preserve drafts and recover work across browser restarts.

Acceptance: teammates can split work, understand who owns it, review an agent's output, and take
over without using chat history as the only source of truth.

### 7. Release gates

Run an actual two-account hackathon rehearsal with a real repository and provider: create a team,
invite, connect GitHub, brief, revise, approve, execute, cancel/recover, inspect tests, publish a PR,
refresh/reconnect both dashboard and office, revoke a member, and export the demo handoff.
Verify backups/restore, migrations, request tracing, job alerts, rate limits, usage ceilings,
retention/deletion, mobile/keyboard/reduced-motion behavior, and onboarding from an empty account.
Ship a documented deployment, rollback path, and honest limitations. Pricing/billing follows
measured usage and an explicit commercial decision, not an assumed requirement.

## Decisions and external setup

- Confirmed: shared online use, individual accounts; first repository selected later.
- Needed before hosted verification: identity/hosting accounts, domain if desired, GitHub App
  installation, provider credentials/consent and execution budget policy.
- Existing local credentials must not silently become shared team credentials.
- The integrated local review app runs on port 5174 with API port 8001, leaving the pre-existing
  5173/8000 processes untouched. This is a local integration review, not a hosted team deployment.
- Keep implementation and test evidence updated here as phases close; do not mark a phase complete
  based on UI presence alone.

## Office and team usability — 4 November 2026

The live Office now provides selectable, crisp native labels, matching generated characters,
role-filtered mission tasks, scoped specialist proposals and a checks/reviewer-gated handoff to
the existing owner decision flow. Its scene and list view use the same persisted state; connection
loss cannot animate retained work as active. See [office-workroom.md](office-workroom.md).

The Team directory defaults to people/invitations, with provider/GitHub settings in Connections.
Recipient-only invitation previews, live member refresh, workspace-change response fencing,
member departure and confirmation dialogs are implemented. Existing members cannot receive
redundant invites. Tests use distinct real API identities against isolated PostgreSQL; a live
browser rehearsal with another human's account is still pending. The one-command local launcher
starts the API, frontend and three existing worker processes with fail-visible supervision.
These changes do not imply local workspace/provider credentials were transferred into cloud hosting.
