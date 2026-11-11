# Team source proposals

Daftar can generate reviewable source changes for an approved mission using the workspace's
linked GitHub repository and explicitly configured ChatGPT account. This is code generation,
not hosted execution: application dependencies, builds, tests, preview hosting, GitHub publication,
and deployment do not run in this worker. Without separate verification, tests remain not run and the repository stays
unchanged. The [isolated checks worker](team-verification.md) can supply actual command results;
Build responses then project the latest test outcome. Plan approval alone never starts generation.

## Operator setup

Use the existing GitHub App and direct ChatGPT planning configuration described in
[github-repositories.md](github-repositories.md) and [chatgpt-planning.md](chatgpt-planning.md).
Keep secrets in the ignored, owner-readable `.env.team.local` and OS credential storage.
Set `DAFTAR_TEAM_BUILDS_ENABLED=true` only for the explicitly authorized
`DAFTAR_PLANNING_WORKSPACE_ID`. The configured account supplies inference for that workspace;
it is not implicitly available to other teams. Apply Alembic migrations, restart the team API,
and run `.venv/bin/python scripts/run-team-builds.py` as a separate long-running process.
No paid infrastructure is provisioned by this feature.

A real worker heartbeat enables launch. A workspace owner opens the latest approved plan's Build
page and explicitly starts an attempt. The launch discloses source transmission to OpenAI.
Members can review attempts; outsiders cannot read their source or patches. Team requests use the
existing authenticated session and CSRF protection. The hosted routes cannot access the privileged
local runner.

## Queue and access guarantees

Requests have a project-scoped idempotency key. Only one queued/generating attempt per project can
start. Jobs use database claims, expiring leases and heartbeat renewal. Cancellation immediately
fences persistence; an in-flight provider request stops at the next streamed chunk. A lost lease
becomes INTERRUPTED and does not replay model calls automatically. A new owner-started attempt is
required. Provider errors are sanitized and retained with the attempt.

The worker revalidates owner membership, the latest approved plan, installation/repository access
and numeric repository identity. Reads are pinned to the default branch's commit SHA. Authorization
and project linking are checked again before saving output. No shell commands or GitHub writes
are performed. Repository instructions are supplied as untrusted coding context.

## Bounds and retained data

Source selection is limited to ten existing UTF-8 files, with ancestor AGENTS.md instructions added.
Files are limited to 150 KB and total source context to 300 KB. Selection considers at most 1,500
eligible paths in a bounded tree response. Secret locations, generated output, workflow files,
binary content and recognized credential patterns are excluded or rejected. These filters are not
an exhaustive secret detector: repository owners must keep credentials out of source control.

Code inference has a ten-minute limit per model call and accepts up to 16 MB of streamed wire data because SSE metadata and repeated output
can exceed the final artifact size. Planning retains its smaller default response budget. Generated
files are independently bounded, unique, and cannot overwrite unread files or traverse symlinks.
The final patch is capped at 600 KB. Empty or invalid output fails instead of recording success.

Before/after text, the patch, summary and pinned commit are persisted as workspace history. Current
workspace members can review those retained artifacts even if GitHub is disconnected later; removing
a workspace member removes their access. There is no automatic artifact expiry in this version.
History lists return metadata only. Authenticated artifact responses disable caching. Patch download
is for human review and does not imply the generated application passed tests.

## Verification and remaining release gates

Automated tests cover authorization, persistence, concurrent idempotency, offline workers,
approval checks, revocation, cancellation, lease expiry, path/content constraints and patch round-trip
application. Provider fixtures are distinct from live inference. Live verification on 26 October 2026: Portfolio attempt
`cb0e94e6-dc5a-4fde-8581-5e747f816509` reached REVIEW against pinned commit
`32c2c3c0cf9d81b86e2d0f3348802a459f51e816`, retaining a 27,091-byte patch for one source file.
The patch passed `git apply --check`, applied to disposable copies of the recorded before-text,
and reproduced the recorded after-text exactly. The review screen and dashboard journal showed
the real result. This checked patch integrity, not the generated application's correctness.
Earlier attempts hit stream-size and planning-time limits; code inference now has separate bounded
limits. The generated application was not executed or published.

Verification: full backend suite 206 passed, one opt-in billable provider smoke test skipped;
after the timeout update, all 35 focused build/provider tests passed. The full web suite passed
110 tests; subsequent history/layout fixes passed all nine focused build/event tests. Python lint,
strict Python/TypeScript checks, OpenAPI consistency and production build passed. The production
bundle still has the existing Vite large-chunk warning. Migration rollback/re-upgrade and schema
drift checks passed against the isolated test database before retaining real build events.

Isolated local execution, retained check/browser evidence, independent review and draft-PR approval
are now implemented; see [team-verification.md](team-verification.md) and
[independent-review.md](independent-review.md). Shared cloud hosting, per-user hosted provider
onboarding and full deployment remain release work.

## Task coverage and review

New generations must return every approved task ID and every acceptance criterion by zero-based
index. Each criterion is either PROPOSED with actual changed-file paths, or NOT_ADDRESSED with a
reason. The server rejects missing/duplicate criteria, unknown tasks, and references to unchanged
files. A model cannot mark its own output VERIFIED. Older proposals without coverage remain
UNASSESSED; their history is not backfilled with invented results.

The mission Tasks tab displays per-criterion status, changed files, and verified counts, with a link
to the exact patch. Owners can verify or reopen a criterion after recording evidence. Those are
explicit human review decisions. They never replace actual isolated check results or model review.
Reviews retain the reviewer, timestamp and revision and emit task.updated in the same transaction.
Other surfaces refresh from that persisted event. Members can read; only owners can review.
Concurrent conflicting decisions return 409, retries are idempotent, and a new attempt cannot
inherit ticks from an older diff. Reviews against an outdated attempt are rejected.

The source worker proposes changes; the coordinator runs isolated checks and hands their evidence
to independent review. [Parallel specialists](parallel-specialists.md) can divide approved
engineering tasks into bounded independent contexts. Criteria become REVIEWED only with matching
source/check evidence. Browser acceptance and the final publication decision remain separate.

When root `AGENTS.md` explicitly requires `node_modules/next/dist/docs/`, generation first
performs a bounded installed-guide preflight. This requires the matching autopilot's recorded
source-transfer and isolated-execution consent. It installs locked dependencies with lifecycle
scripts disabled, disconnects registry access, and reads the installed App Router installation,
layouts/pages and ESLint guides with a fixed reader. No commands from repository instructions
run. The full guide text, package version, hashes, command identity, successful exit and timestamp
are retained before generation and supplied to both combined and specialist engineers. These
references never enter the editable source manifest or patch base. Missing guides, missing
consent, failed installs and cancellation stop generation; they do not receive invented evidence.
This supports that explicit Next.js convention, not arbitrary documentation or command requests.


Live task-coverage rehearsal on 26 October 2026: attempt
`ddfc9a39-352e-45f3-ae34-bebce2e9afb9` reached REVIEW with six tasks and 32 criteria:
19 PROPOSED, 13 NOT_ADDRESSED, zero automatically verified. Its three-file, 40,086-byte patch
passed check/application round-trip against the retained before/after text. This is proposal
coverage, not proof that those 19 criteria work. Full verification for this slice: 218 backend tests,
116 frontend tests, strict types, lint, production build, OpenAPI consistency and isolated migration
rollback/re-upgrade/drift checks passed; subsequent build-entry navigation passed 14 focused UI tests.

## Unfinished work and retry decisions

New proposals may classify an unaddressed criterion as `CODE`, `HUMAN`, `EXTERNAL`, or `EVIDENCE`.
These are model-reported handoff reasons, not independent proof. After passing checks, the
coordinator retries only when at least one criterion is classified as code work and the attempt
budget remains. Human decisions, external access, missing evidence, and older unclassified items
remain visible for review. A concrete failed check may still trigger a bounded repair. Missing
or incomplete task coverage never counts as a completed mission. These rules do not automatically verify criteria. A separate model request now reviews checked
patches, persists findings and can request a bounded repair. Human acceptance remains separate.
