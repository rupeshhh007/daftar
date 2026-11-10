# Daftar autonomous team release

Updated 28 October 2026. This is the release plan; unchecked items are not implemented features.

## Intended workflow

A teammate describes a project in Daftar, selects their authorized provider accounts, reviews a
plan, and starts a bounded team run. Specialists work against an immutable source revision in
isolated workspaces. Daftar retains their handoffs, patches, checks, previews and decisions. A
human reviews the result and authorizes publication. Dashboard and Office show the same work.
OAuth consent may open the provider's website; source editing, task management and review belong
inside Daftar. The release must not depend on this Codex chat staying open.

## Delivery order and acceptance gates

1. **Office reflects execution — implemented.** Engineering and automated verification states
   come from persisted work records. Only an unexpired worker lease produces active status.
   Queued work is idle, failed/interrupted work needs attention, and a proposed patch waits for
   review. Published drafts remain human-review-pending. Office refreshes the roster on worker
   events and every five seconds, discovers a mission without browser-local history, and links
   each operational agent to its actual mission. Tests and a live browser check cover this slice.
   Automated verification is explicitly named Verification; it is not an independent AI reviewer.
2. **Provider account connections — partly implemented.** Owner-only account catalog and
   revisioned role controls are available on Team. The explicitly authorized host ChatGPT
   account supports direct planning and Codex source proposals. Native connection metadata is
   scoped to its workspace and owner; credentials remain outside the database/browser.
   Claude has a restricted CLI adapter and operator setup helper, but no live Claude account
   has been verified. Google is deferred and cannot be registered or launched. General
   teammate self-service connect/reconnect/disconnect and model discovery remain unfinished.
3. **Role assignments — implemented for existing roles; independent AI review pending.**
   Manager and Product Manager use independently pinned provider/account/model configurations
   and one shared request budget. Planning remains sequential because Product consumes the
   Manager's outline. Engineer can use ChatGPT or the real Codex app-server, with the selected
   source sent only to its approved destination. New settings affect new runs; queued builds,
   autopilot repairs and planning revisions retain their original configuration. Revoked native
   connections and removed owners fail closed before another model call. Office exposes the
   provider/model recorded on the actual run, including on reload. Source proposals remain
   unverified until isolated checks and human review. Verification is still automated checks,
   not an independent AI reviewer. Parallel specialists are not implemented.
4. **Coordinated execution — pending.** Durable dependency graph, per-task leases, shared context
   artifacts, explicit handoffs and a bounded repair budget. Independent tasks may run in
   parallel in separate workspaces. Overlapping file changes require a serialized integration
   step and fresh checks. A provider's completion message alone cannot finish a task. Stop,
   restart, provider exhaustion and partial failure must preserve exact evidence without
   duplicating external writes. The existing bounded generation/check autopilot is the starting
   point; it is not yet a parallel multi-provider agent team.
5. **Shared release and deployment — pending.** Free-tier-compatible database/API/worker hosting,
   reconnect after sleep, two-account collaboration rehearsal, deployment preview and explicit
   release approval. Repository branch creation may trigger the repository's existing CI or
   hosting automations; show that consequence before publication. Do not promise free always-on
   workers or unrestricted project stacks. Current isolated checks support bounded Node projects.

## Provider integration evidence

- **ChatGPT / Codex:** Direct ChatGPT planning remains the default. Engineer can now select
  Codex in Team, using the same owner-authorized ChatGPT account through the official
  [app-server integration](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server).
  A real connection request and a public one-file fixture passed the production patch schema.
  The harness uses an ephemeral home and empty source directory, confirms its named restricted
  permission profile before sending source, disables host shell/connectors/browsing/image tools
  and nested agents, denies every server tool/permission callback, and returns schema-validated
  changes. It does not run repository scripts. The existing Vercel sandbox independently runs
  approved checks. This is bounded source generation with repair feedback, not a remote Codex
  terminal or a parallel autonomous team. Interrupted output is discarded, never published.
- **Gemini — deferred:** Google's
  [deprecation notice](https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals)
  retires consumer CLI sign-in. The installed official CLI rejected the attempted sign-in.
  [Antigravity terms](https://antigravity.google/terms) prohibit third-party personal OAuth use.
  Daftar does not use that route. No Google connection was verified, no private repository
  source was sent to Google, and no paid API fallback was activated. The legacy Gemini API-key
  planner is separate and remains outside this subscription setup.
- **Claude:** Anthropic's [7 October subscription update](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)
  states that authenticated Agent SDK and `claude -p` usage still draws on subscription limits.
  Its [account guidance](https://support.claude.com/en/articles/13189465-log-in-to-your-claude-account)
  distinguishes native subscription use from third-party API access. Use an official SDK/CLI
  adapter with an owner-authorized account; do not scrape browser sessions or import raw tokens.
  Product distribution/authentication requirements still need review. Claude CLI was not found
  on this host, and no Claude integration is claimed.

New provider transmissions require explicit source/destination consent. The source launcher
and bounded autopilot reject a stale destination rather than silently changing providers.
Changing an Engineer assignment does not rerun, merge or publish an existing attempt.

## Verification history

The full backend suite passed 269 tests with the billable live Gemini test explicitly skipped.
After query optimization, four targeted tests passed for roster states, concurrent/unleased
attempt selection, verification and publication. The web suite passed 140 tests and the Office
package passed 10 tests. TypeScript, strict mypy, Ruff and the production build passed.
The browser rehearsal used the real Portfolio workspace: Office → Engineer → Open mission reached
the original mission, and the roster recovered after the API restart. Desktop rendering was
inspected; mobile Office rendering was not verified. Existing router/test warnings and the Vite
large-chunk warning remain. These checks do not verify a Gemini/Claude account or parallel run.

## Completion definition

Before calling this a usable autonomous team release, demonstrate two separate real accounts
joining one workspace, choosing supported providers, planning and revising a mission, coordinating
isolated implementation and independent review, recovering from an interruption, passing declared
checks, inspecting previews and publishing one approved draft PR. Rehearse membership removal and
provider disconnect during a run. Publish the evidence and exact unsupported cases with the release.

## Provider and role release (28 October)

The new migrations were rolled back and reapplied on `daftar_product_test`; Alembic found no
schema drift. The provider-account migration was then applied to the local application database.
The API, planning, source and verification workers were restarted. No cloud Supabase schema,
production deployment or GitHub repository permissions were changed in this release.

Regression coverage includes owner/member/workspace boundaries, revision conflicts, idempotent
mission retries after disconnect, immutable role/build policies, shared planning budgets, native
subscription revocation between source-selection and generation, and actual Codex adapter routing.
Codex protocol fixtures cover rejected tool requests, cancellation, timeout, disconnected output
and failed turns. Browser QA also covers the real CORS preflight for saving an assignment; a
successful direct API test alone did not expose that missing method.

The full backend suite passed 297 tests with the billable Gemini API smoke explicitly skipped;
final focused provider/autopilot regressions passed 9 tests after the retained-patch attribution
fix. The web suite passed 145 tests. Strict mypy, Ruff, TypeScript and the production build passed.
Browser QA saved Engineer → Codex in Testing-2 and confirmed it after reload; Manager and Product
remain ChatGPT. The existing Portfolio patch/check history remains viewable, and its New attempt
control names the current OpenAI/Codex destination. No new Portfolio generation, verification,
GitHub write, merge or deployment was started by these provider checks. The live Codex requests
contained only a small connection check and a public hello-world fixture. Desktop settings were
visually inspected; mobile settings and a private-repository Codex run were not live-verified.
Existing router/test warnings and the Vite large-chunk warning remain.

## Glassmorphism mission rehearsal

The approved Portfolio mission was actually planned with ChatGPT and generated with Codex. Its
first attempt changed only `docs/glassmorphism-discovery.md`: 7 criteria were proposed and 24
were unaddressed. Codex reported that target selection and baseline evidence were missing, so it
made no styling change. This is not a completed mission. The isolated check stopped before
creating a sandbox because the saved Vercel credential no longer had team access.

Source generation now instructs the agent to make and document routine provisional choices
within the approved scope, without inventing human approval, visual baselines or check results.
The Vercel executor reports denied credentials with a reconnect message, and the setup helper has
a read-only `--diagnose` mode that reports endpoint status without saving or printing the token.
The project-scoped credential's ability to verify Hobby billing still needs confirmation before
checks can resume; no free-tier guard has been bypassed. Parallel role execution and an independent
AI reviewer remain release requirements.
