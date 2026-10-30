# Independent patch review

After isolated checks pass, a mission queues one durable review for that exact verification and
patch digest. The engineering worker performs a separate model request using the mission's
consented provider policy. It receives approved task context, complete changed-file before/after
text, bounded check logs and source-read snapshots persisted before implementation generation.
Snapshots contain actual pinned source, its digest and the text supplied to the engineer; they
establish source availability and ordering, not internal reasoning. Legacy patches without these
records require fresh generation on rerun. Snapshots are not exposed in browser API responses.
The reviewer cannot execute commands, fetch files, modify source or publish.
This is an independent context, not an independently purchased account or a different model.

The model returns PASS, REQUEST_CHANGES or NEEDS_INPUT. Change requests require actionable findings
referencing actual changed files. Missing human decisions and evidence remain explicit. Findings
feed the next engineering attempt within the existing budget. A review can mark a criterion REVIEWED only when its report covers every approved criterion and
cites actual changed files or unchanged files with validated pinned read digests, plus actual
passed check labels for that criterion. This is model
review, distinct from owner VERIFIED evidence. Old reports without criterion coverage are not
backfilled. Reopened owner reviews override model support; changed patch digests or failed/stale
checks remove automatic support. Publication requires both independent PASS and every criterion
REVIEWED or VERIFIED. The final GitHub action remains explicitly owner-approved.

Queue claims, renewable leases and cancellation fence late results. Interrupted or failed reviews
stop for input rather than replaying model calls. The dashboard reports review findings, and the
Reviewer in the office derives its activity from these same saved records. Execution is currently
serial per worker; dynamic agent creation and parallel task execution are not implemented here.

A completed but invalid evidence report gets at most one correction request against the same
source and check evidence. Provider/network failures are not replayed automatically. Owners can
retry the latest failed/interrupted reviewer without generating another patch or rerunning the
sandbox. Stale patches, other active missions, non-passing checks and non-owner requests cannot
start that recovery action.

## Live rehearsal — 30 October 2026

Portfolio mission `485f1756-4ff3-4635-bba8-5a16bef4fb33`, plan
`99399973-4226-4a82-8ce0-7f87185f3471`, retained build
`b5cfa4a7-5814-49b0-a537-7ecc0c8dba5e` reached the owner decision screen.
The patch changes only an apostrophe's JSX representation in `app/page.tsx`.
Dependencies, browser runtime, lint, production build and the three-width root-route browser
audit all passed in local Docker. The independent reviewer returned PASS and supported all five
criteria using actual source-read and check evidence. The UI showed engineering 2/2 and reviewer
3/3 as Reviewed by agent; no owner verification decisions were inserted. The publication preview
showed 5/5 agent-supported and 0/5 owner-verified criteria, with creation disabled until owner
approval. No GitHub publication was requested for this rehearsal.

The rehearsal also exposed and fixed missing image setup, bounded local build/capture timing,
missing unchanged-source evidence, review-only recovery, stale task-evidence reconciliation and
proposal text incorrectly presented as a final delivery summary. This validates this narrow
mission, not arbitrary app generation, parallel subagents or hosted team execution.
