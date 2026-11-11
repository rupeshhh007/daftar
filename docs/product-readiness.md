# Daftar pilot readiness

## Hosted rehearsal — 11 November 2026

The hosted Daftar Team workspace completed Portfolio mission
`5e5cb81f-40c3-46ed-830d-5a187d77df0f` through planning, owner plan approval,
engineering, isolated verification and independent review. Its manager allocated one
engineering task and one concurrent engineer, followed by a separate reviewer.

The first source attempt passed configured checks but reached NEEDS_INPUT with seven
of eight criteria supported: the installed Next.js guides required by repository
instructions had not been supplied. That criterion stayed unticked. The resulting
fix adds a consented isolated guide preflight before generation and fresh-attempt
recovery when that evidence is missing. No review gate was bypassed or manually ticked.

Recovery build `a3c1a149-01c4-4a2e-bf90-50a79037b1c2` retained the exact original
one-file patch: only the reported apostrophe in `app/page.tsx` becomes `&apos;`, with
identical decoded text. Its specialist consulted the supplied instructions and guides
and proposed no cosmetic extra edit. Actual full-text reads of the installed Next.js
16.2.9 installation, layouts/pages and ESLint guides were retained before generation.

Verification `1870f506-613b-40d0-b0bf-506d1b37c7a7` passed dependency installation,
browser-runtime setup, `npm run lint`, `npm run build` and the root-route browser smoke
check. The retained renderings cover 390, 768 and 1440 pixels. Lint reported two existing
image warnings. The repository has no test script, and no test execution or human
visual acceptance is claimed for Portfolio.

Independent review `41ac0b2f-35af-448b-8523-d4d22b4149cc` returned PASS with all eight
criteria supported. The coordinator reached REVIEW, and the mission UI showed
**Ready for your decision**, **8/8 reviewed**, the delivery summary and the final
draft-PR review action. These are agent-reviewed criteria, not human verification.
The owner approval checkbox was left unchecked; no publication request, Portfolio
branch/PR write, merge or deployment occurred in this rehearsal.

Direct Office links now select the project in the URL before rendering, rather than
showing the first workspace project. Hosted browser checks confirmed Portfolio's
mission and reviewed task match the dashboard, and zoom/fit controls work. Connection
retry recovered after the free service deployment switched instances. Daftar PRs #10
and #11 merged after green CI; runtime commit `fefd53035533ad45e9e76da984bd0529150229e3`
is live on the existing free Render service.

Validation for these fixes: 460 backend tests passed, two explicit opt-in checks
skipped; 238 web tests and 11 Office tests passed; strict Python/TypeScript checks,
Ruff lint/format, contract CI and the production build passed. This bounded rehearsal
does not prove every project type or user journey. A real second-person invite/join
rehearsal remains unavailable without another account. Shared planning supports workspace
isolation, while source/check/review/publication execution is still configured for this
single pilot workspace. Free Render idle suspension, provider allowance limits and
expiring sandbox credentials remain operational constraints. Google remains deferred.

## Integration checkpoint — 10 November 2026

Project teams now have a persisted roster, owner add/remove, self-join/leave and assignment
enrollment. Membership changes retain discussions and release tasks with revisioned events.
Composite workspace constraints and authorization-race regressions cover cross-workspace and
revoked-member writes. This is project coordination, not private project access control.

The scoped hosted pipeline can supervise planning, source, checks, review, assistant and
approved publication without a separate Python process per stage. It retains existing
consent and evidence gates; installing it does not activate hosted execution. GitHub and
sandbox configuration, role selection and a live hosted execution rehearsal remain required.

UI verification found and fixed misleading sign-in pending labels, mobile navigation focus
escape, overlapping mobile collapse controls and Office sample links losing preview mode.
Native navigation now contains keyboard focus, closes with Escape and returns focus to its
opener. Project-team loading/error states, failed writes, permissions and stale responses
have component tests. Browser checks exercised the explicitly labeled sample dashboard and
Office; those fixtures are not live agent evidence.

The integrated backend suite passed 440 tests, with the two opt-in provider/browser sandbox
tests skipped. The web suite passed 236 tests, plus 11 Office tests. Python/TypeScript checks,
lint, contracts generation and the production build passed. The additive migration passed
down/up and schema-drift checks against the disposable test database. Existing large bundle
and React Router future-version warnings remain. These results do not establish a completed
hosted mission or a real two-person team rehearsal.

Daftar is an owner-controlled engineering workspace, with a dashboard and Office
showing the same persisted mission, specialist, review and check records.
A generated patch is a proposal. Task ticks require retained review evidence;
passing configured scripts is not proof that every user journey works.

## User setup versus service setup

A teammate's intended path is **sign in → accept invite → open project**. They do
not install Docker, create a Supabase project, generate a GitHub App secret or
configure database keys. Team chat and task discussion require no provider account.

The workspace owner connects the team's repository and selects verified agent
accounts. The service operator provisions the database, identity callback, GitHub
App and isolated execution backend once. Those operator steps must not become a
checklist presented to each teammate. The local checkout and transfer scripts
are pilot/operator tools, not the final hosted onboarding experience.

The free hosted frontend/API currently has a separate database from Testing-2.
Provider pairing is implemented. Hosted planning can use `DAFTAR_PLANNING_PROVIDER=workspace`
with the protected database vault and `DAFTAR_SERVICE_ROLES=api,planning`. Each workspace owner
must select Manager and Product Manager accounts in Team → Connections. New missions pin both
accounts; the shared planning worker never falls back to an operator account, a different
workspace or a local CLI profile. Legacy and non-ChatGPT jobs remain outside this worker's queue.
The supervisor initializes LangGraph checkpoints before accepting jobs.

Source generation, assistant replies, independent review, sandbox checks and publication workers
still use the explicitly configured single-workspace execution path. Hosted planning does not
make those stages available. Customer-facing account onboarding and a completed hosted mission
rehearsal remain release requirements.

## Agent decisions and resource control

The Manager proposes scope and an execution policy: at most eight engineering
tasks and one or two concurrent engineers. The Product Manager supplies concrete
acceptance criteria and dependencies within that allocation. The planning
artifact rejects an engineering task count above the manager's budget.

In specialist mode, each approved engineering task has a durable execution
record. The executor enforces the manager's concurrency choice and serializes
shared-file hazards even when tasks were described as independent. Legacy plans
retain the prior two-worker ceiling. The owner can choose one combined engineer
and a bounded one-to-three-attempt loop before execution. Independent review
and configured isolated checks remain required before the final PR decision.

The start dialog shows planned engineering request counts. These are not token
prices or guaranteed subscription quota usage: review, provider retries and
recovery can use additional allowance. Team chat makes no model calls. Actual
provider quota reporting and a durable per-mission usage ledger are still needed
before claiming a complete spending dashboard or a strict account-wide budget.

## Evidence required for release

- Local provider → repository source → proposed patch → isolated lint/build →
  independent reviewer → task evidence → owner PR decision.
- Browser acceptance for the specific changed interaction; distinguish this from
  automated root-route smoke checks.
- Real teammate invitation, session refresh, role permissions and chat delivery.
  Separate automated identities cover access and delivery regressions but do not
  replace the human rehearsal.
- Hosted execution while the operator's laptop is off, with reconnect and worker
  failure states that cannot resemble success.
- Free-tier limits stated honestly. The current Render service sleeps when idle;
  it cannot promise uninterrupted autonomous work.

GitHub publication is an owner decision on the exact retained patch. Merge and
production deployment are separate operations. Do not describe the whole product
as finished while hosted execution, ordinary-user onboarding and these release
checks remain incomplete.

## Verified rehearsal — 4 November 2026

Portfolio mission `64cacc95-4da0-4a72-b022-9ff0dbae6075` used approved plan
`d3a2d534-c99e-4ea7-bfd2-20caff7e4151`: one engineering task, one concurrent
engineer, seven acceptance criteria. An initial overcomplicated plan was revised
before approval. The patch changes two files for contact-link accessibility.

Verification `22faa548-3783-48d6-8ed1-295d85d26148` passed dependency installation,
browser runtime preparation, lint, production build and browser smoke checks.
The repository has no test script. The first check attempt stopped because local
Docker was unavailable; the retry reused the retained patch. No regeneration was
needed for that recovery.

The independent review initially failed with a provider response error. Retrying
review retained the patch and passed check record. The completed reviewer found
no concrete code defect but returned NEEDS_INPUT: keyboard traversal, focus
visibility/clipping in both themes, accessible names and unchanged unfocused
appearance need actual interaction evidence. Root-route screenshots do not
establish these properties. The mission is not complete, task criteria have not
been blanket-checked, and PR publication remains gated. No PR was published.

Release `e33ee20` is live on the free hosted API. That release also fixes durable
specialist tracking for a single engineering task; the rehearsal was generated
before that worker fix was loaded. Eight focused executor tests and worker type
checking passed. The preceding release passed 388 backend/worker tests (one
opt-in live-provider test skipped), 194 web tests and 11 Office tests, frontend
type checking and production build. The isolated migration round trip passed.

## Remaining work, in delivery order

1. **Hosted execution and owner onboarding.** One owner connects repository and
   agent access in the product; teammates only sign in and accept an invite.
   Complete authorized hosted account/repository setup, workspace-scoped worker
   scheduling and sandbox execution. Prove a mission continues after the
   operator's laptop is shut down. A free sleeping web service is not an always-on
   worker.
2. **Acceptance-driven browser verification.** Run interaction checks against the
   exact retained patch, preserve route/viewport/theme/action evidence and make
   it available to the independent reviewer. Report genuinely human decisions
   separately. Prove the Portfolio keyboard mission can complete without
   substituting smoke checks for its acceptance criteria.
3. **Durable recovery and resource accounting.** Retain safe, actionable provider
   failure categories; bound retries and resume only the failed stage. Record
   actual provider requests and available usage metadata per mission/role,
   distinguishing reported usage from estimates. Add enforceable request limits
   before presenting a hard spending control.
4. **Team release rehearsal.** Verify invitation, simultaneous independent
   sessions, role changes, chat catch-up and access removal with a second human
   account. Automated identity tests already cover core authorization; the human
   rehearsal is still outstanding. Add mentions and notifications after delivery
   and access behavior are proven.
5. **One clear daily workflow.** Bring requests, assignments, blocked decisions,
   changed files, preview, checks, reviewer findings and the final owner PR
   decision together. Office must open the same actionable records, with real
   agent status and useful handoffs. Avoid additional decorative activity or
   redundant approval steps.
6. **Release/deployment lifecycle.** Add explicit preview expiration, deployment
   status, failure recovery and rollback support for supported project types.
   Keep merging and production publication distinct owner-controlled actions.

The pilot is useful for supervised engineering work today. Calling it a complete
hosted replacement for every project tool requires the above outcomes, measured
with real projects rather than a larger feature count.

## Browser interaction probes

Engineering proposals can now attach up to sixteen declarative browser probes to
their task criteria. Each selects a local path, one CSS target, an expected role
and exact accessible name, a viewport and a preferred color scheme. The isolated
runner checks visibility/name matching and, for keyboard probes, uses actual Tab
and Shift+Tab events. It never grants generated code browser-control authority,
clicks links, submits forms or provides authenticated user sessions.

Validated observations are retained in the verification record and shown in the
existing checks view. The reviewer receives structured results rather than only
truncated logs. A criterion with proposed probes cannot be supported without
matching passed observations for that exact task, criterion and probe definition.
Failed probes enter the existing bounded repair loop with the retained patch;
invalid reports and uncertain infrastructure outcomes stop for inspection. Actual
command exit codes remain separate from the attempt's overall result.

This extends acceptance evidence; it is not complete browser autonomy. Probes are
proposed by the engineer after reading source, not an independent exhaustive test
plan. Media emulation does not operate an app-specific theme switch. Focus CSS
measurements do not prove contrast or unclipped indicators. Authenticated flows,
visual baseline comparison, screen-reader announcements and arbitrary multi-step
journeys remain unverified unless separately tested. The earlier Portfolio patch
has not acquired new evidence merely because this runner was added.

The opt-in regression `DAFTAR_RUN_BROWSER_FIXTURE=1 .venv/bin/pytest -q
services/worker/tests/test_browser_sandbox.py` uses a clearly labeled static
fixture inside the real isolated Docker/Chromium runner, without creating any
mission records. It checks a working link, a link removed from Tab order, a wrong
accessible name and an ambiguous selector, then reruns the working probe alone.

Verification on 4 November: the opt-in real Chromium fixture passed; the full
backend/worker suite passed 400 tests with the two opt-in tests skipped in that
separate run. All 195 web tests, type checks, lint and the production build passed.
The Portfolio source attempt `9f68c82f-eff6-48c3-887e-d38551bc91bc` failed with
`CODEX_RESPONSE_FAILED` before returning a new proposal. It produced no browser
probe evidence. The prior patch and checks remain retained; this is not a passing
Portfolio end-to-end rehearsal of the new probes.

## Retained-patch recovery — 7 November 2026

After a failed, cancelled or interrupted generation, mission status can offer a
retained proposal from the same approved plan and currently linked repository.
**Use retained patch** explicitly starts fresh isolated checks on that proposal.
The failed-build page links back to mission recovery. The resume action is
owner-only, requires execution/source consent, serializes against project work
and is idempotent within the selected patch. Reopened criteria, missing pinned
source evidence and mismatched repositories are rejected. Failed attempts remain
in history; neither their state nor an older approval is rewritten.

Live Portfolio recovery `9023e8c5-50fb-44d5-b040-f458a51c1718` reused parent
`633a2be8-73ab-4f04-b395-3a897bcae8e1` as attempt
`7668a9a7-89ef-4de9-8b4e-42345e4d13f0`. The patch digest was identical and no
generation request was made for that first attempt. Verification
`053f00f9-a927-4c50-8547-948b494aeec3` passed dependency/runtime installation,
lint, production build and root-route browser smoke checks. Independent review
completed with NEEDS_INPUT for keyboard/accessibility and visual-comparison
evidence. Publication remains gated; no PR or deployment was requested. The
earlier failed generation remains FAILED with its original error code.

The Codex adapter now handles the installed app-server protocol's `willRetry`
notification. It waits for at most two matching thread/turn retry notices within
the existing timeout, clears earlier output and requires a completed final
result. Terminal errors, unrelated-thread errors, timeout, cancellation and
exhausted recovery remain failures. This does not launch a second model request
from Daftar. It fixes an adapter behavior reproduced with protocol fixtures; it
does not establish the cause of the earlier Portfolio generation failure. A
small live check using the full proposal schema passed without repository source.

Release verification: 412 backend/worker tests passed with the two opt-in live
tests skipped, 197 web tests passed, and type checking, lint and production build
passed. The final metadata-only recovery query also passed its focused workflow
regressions. This release does not activate hosted workers or remove the remaining
browser acceptance and hosted onboarding requirements.

## ChatGPT assistant and actionable review — 7 November 2026

`/app/chat` is now an authenticated, private workspace assistant rather than the
old unavailable screen or the operator-only local runtime. Conversations and
ordered messages are persisted, scoped to their author and workspace, and use
the Manager's connected ChatGPT account through the normal ChatGPT provider.
The assistant receives the selected project's name/description and conversation;
it has no repository tools and must not invent source inspection or execution.
Code blocks, copy actions, tables, conversation history, cancellation and an
explicit mission-draft action are implemented. Draft conversion uses a stable
message-based request key so a lost response or repeated action does not create
another mission. Human team chat remains separate at `/app/team`.

The existing source worker hosts the assistant queue on a separate thread; a
teammate does not start another process or Docker for chat. Per-user hourly
request limits, workspace queue limits, bounded history and a 90-second request
timeout protect this pilot. Cancellation fences late replies. An expired reply
lease becomes INTERRUPTED without automatically replaying inference. These are
request controls, not a claim of unlimited/free ChatGPT usage or a complete
account-wide spending ledger. Hosted account/worker setup is still required.

A waiting independent review now has **Review requested input**, opening the
mission's durable `#review` URL. The owner can inspect the exact retained patch,
open a criterion, record concrete evidence, save, and choose **Review again**.
Office links to that same destination. Saved owner evidence is included in the
next independent review, explicitly identified as a human attestation rather
than an automated check. Missing evidence and failed checks still block the
final decision. A distinct Reviewer provider assignment lets new runs use
ChatGPT for independent review while Codex handles engineering. Existing runs
retain their previously consented provider snapshot.

Live browser checks confirmed a real ChatGPT reply, persisted history, a rendered
table/code block, explicit draft-to-mission creation, planning approval, and the
human-evidence dialog without falsely checking any criterion. The chat composer
is compact; chat/team-only screens release unused Office event streams instead
of consuming browser connections. Mission/Office headings use a short first
line until an explicit title exists rather than displaying the full request.

The real Portfolio documentation rehearsal exposed malformed specialist path
selection. Source selection now uses the exact manifest as a structured-output
enum when it fits the [documented schema limits](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses).
Runtime validation remains authoritative, permits one bounded correction and
stops after a second invalid selection. Invalid selection metadata is retained
for diagnosis. Large manifests use runtime validation/correction without
truncating the available source list. The corrected documentation attempt passed source selection and generated its
single-file proposal. Isolated lint then stopped on an existing JSX apostrophe
error in `app/page.tsx`; no out-of-scope repair or publication occurred.

A separate, explicitly approved repair mission
`d8e67f3a-8410-4448-ae23-ab38ef52902a` completed the full local workflow. Plan
`c303eaff-9d7e-4daa-b476-09c511f75c3c` allocated one engineer. Codex proposal
`3ff41dea-d024-47a4-887f-68d62ab0ad76` changed only one apostrophe to an HTML
entity in `app/page.tsx`; static comparison confirmed one replacement and equal
HTML-decoded source. Verification `ab900f43-2a06-4031-a081-afb76f096b40` passed
installation, browser runtime, lint, production build and root-route browser
checks. The separate `chatgpt_plan` reviewer returned PASS, and the UI updated
to 7/7 agent-reviewed criteria with the delivery summary and final PR review
action. The draft-PR confirmation was inspected and cancelled without approving
publication. This remains an unmerged retained proposal, not a change to the
Portfolio repository. No human visual acceptance was fabricated.

The final UI also removes the duplicate legacy build entry point for team
missions and replaces the stale acceptance-waiting phase after a completed
passing review with the actual owner-decision state. The free Render deployment
passed health and chat-route requests, published the new assistant/reviewer
contracts, applied the additive migration, and continued rejecting local-runtime
access. It still has no transferred local provider/GitHub credentials or active
hosted mission workers.

Verification: the integrated backend/worker suite passed 423 tests, with the two
opt-in live tests skipped. The final manifest-boundary and recovery suite passed
11 tests; the final web suite passed 211 tests. Python/TypeScript checks, lint and the
production build passed. The additive migration passed a fresh install,
down/up round trip and schema drift check in a disposable database, and was
applied to the local pilot. These checks do not substitute for the remaining
hosted execution, real teammate and browser-acceptance release requirements.

## Hosted planning configuration

The free web service can run its planning process alongside the API while it is awake. This is
not an always-on worker guarantee: idle suspension pauses processing; durable queued jobs and
leases allow recovery after startup. Running without the planning role does not execute jobs.

Workspace mode requires an encrypted database credential store and an existing protected vault
key. It accepts no global planning account or model. Connecting a local account to the hosted
vault remains an explicit owner-approved transfer; deploying this mode transfers no credentials.
Missing role selections fail before creating a queued mission. Owner/account authorization is
checked again before each role's inference. Existing local single-workspace configuration is
unchanged, and workspace mode does not enable hosted builds or grant repository access.

## Verified hosted planning rehearsal — 8 November 2026

The owner explicitly moved the selected ChatGPT connection into the protected hosted vault for
Daftar Team. The transfer helper confirmed import before removing local access; the local
registration is now disconnected. Manager and Product Manager assignments both retain
`chatgpt_plan` with `gpt-6.1-sol`. No GitHub credentials were transferred.

Hosted project `7f0ddc12-c89c-4b99-a125-7eba20d82cc3` contains mission
`b9610429-1fc7-4b8c-93f9-1394941df9d2`, a concise React stopwatch planning request with no
repository attached. Its queue job succeeded on attempt one. Retained events show Manager then
Product Manager activity using the selected ChatGPT provider. Plan
`4d206d27-c03f-4537-bfc5-cbe9fa6f7fd8` has one engineering task and eight acceptance criteria.
The mission reached AWAITING_APPROVAL without the assistant deciding the approval. The owner
subsequently approved it at 11:53 UTC; its persisted state is PLAN_APPROVED. The hosted UI still
shows no build attempt and disabled Autopilot because hosted engineering is not configured.
No task completion, implementation, source inspection, isolated checks, PR or deployment is
claimed by this rehearsal.
