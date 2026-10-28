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
2. **Provider account connections — pending.** Per-user account records, credential isolation,
   connect/reconnect/disconnect, explicit workspace authorization and model discovery. Keep
   subscription and metered API connections distinct. Never silently switch to paid API keys.
   Do not make another teammate's subscription usable simply because both share a workspace.
   Validate revoked/expired credentials, plan limits, cancellation and account switching with
   each live provider before offering its launch control.
3. **Role assignments and independent review — pending.** Persist a provider/account/model for
   each role. Pin that configuration to each run; subsequent edits affect future work. Existing
   Manager → Product Manager planning is sequential. Add independent source-based engineering
   review with structured findings and artifact references; no hidden reasoning in the UI.
   An AI review recommendation must not mark human acceptance criteria complete.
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

- **ChatGPT / Codex:** Daftar already has owner-scoped direct ChatGPT planning and source
  proposals. Local Codex runtime exists; remote team execution is unfinished. OpenAI documents
  [Codex app-server with ChatGPT-plan authentication](https://developers.openai.com/siwc/token-sharing-open-source/codex-app-server).
- **Gemini:** Google's [CLI authentication documentation](https://geminicli.com/docs/get-started/authentication/)
  supports Google account sign-in and says Pro/Ultra subscribers should use their subscription
  account. This establishes an official CLI route, not a general third-party web OAuth API.
  Gemini CLI is installed on this host; no authentication, inference or Daftar account connection
  was verified in this slice. The existing Gemini API-key planner is a different integration.
- **Claude:** Anthropic's [7 October subscription update](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)
  states that authenticated Agent SDK and `claude -p` usage still draws on subscription limits.
  Its [account guidance](https://support.claude.com/en/articles/13189465-log-in-to-your-claude-account)
  distinguishes native subscription use from third-party API access. Use an official SDK/CLI
  adapter with an owner-authorized account; do not scrape browser sessions or import raw tokens.
  Product distribution/authentication requirements still need review. Claude CLI was not found
  on this host, and no Claude integration is claimed.

No provider was connected, installed, invoked, or granted private repository source as part of
the Office projection change. New provider transmissions need explicit source/destination consent.

## Office slice verification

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
