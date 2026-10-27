# Durable mission autopilot

An owner can start a bounded loop from an approved mission. The loop reuses the latest retained
patch for that same plan/repository when available, checks it, and requests a cumulative repair
when configured checks fail or criteria remain unaddressed. It stops after one to three attempts.
Generation uses the connected workspace ChatGPT account. This is not the remote Codex tool agent.

## Work and evidence

The API records the immutable approved plan, requester, source-transfer consent, attempt ceiling,
and idempotency key. A PostgreSQL controller queues the existing source and verification workers;
it does not call models in HTTP requests. Project locking and a partial unique index prevent
competing active controllers. Repeating an identical request returns its existing controller.

Repairs retain the original pinned Git commit, previous changes, criterion coverage and bounded
check output. Check output is untrusted context. The resulting patch is cumulative against the
original commit, including retained additions and explicit reverts. Existing source/size/path
limits still apply. A ready patch is not a verified task.

Actual events feed both the dashboard and office. Attempts, check logs, private viewport images
and the patch are available inside the mission. Worker heartbeats control launch availability.
Cancellation fences queued/running work and requests sandbox cleanup. Requester revocation,
plan replacement and repository changes stop progress. Unknown command outcomes, interrupted
work and provider failures are not automatically replayed. A fresh owner launch is required.

## States

- BUILDING: generating changes or preparing the retained patch.
- CHECKING: queued/running isolated checks.
- REVIEW: configured checks passed and no criteria are self-reported as unaddressed; human acceptance is still required.
- NEEDS_INPUT: budget exhausted, criteria missing, provider failure, or other non-replayable outcome.
- CANCELLED / FAILED: actual cancellation or controller failure.

Autopilot never marks criteria verified, publishes to GitHub, merges, or deploys. Acceptance
reviews stay tied to the specific current patch. The GitHub App remains read-only. Remote Codex,
publication approval and shared cloud hosting remain release work.

## Live rehearsal

On 27 October 2026 the Portfolio mission completed a two-attempt source/check loop without manual
queue advancement. Both attempts passed dependency installation, lint and build; no test script
exists. The final proposal still reported 13 unaddressed criteria, so the controller stopped as
NEEDS_INPUT. This demonstrates bounded orchestration, not completed product acceptance.

A retained-patch rehearsal then passed real isolated lint/build and browser capture at 390, 768
and 1440 pixels. Three private JPEGs and root-route metrics were retained and the sandbox stopped.
The first live browser attempts exposed a deprecated image field, missing NSS/NSPR libraries and
a single-process context lifecycle issue; each failure stayed failed with logs. Corrected requests,
bundled libraries and a single retained context passed. External-service behavior and remaining
13 acceptance criteria are still unverified. Browser infrastructure capture failures do not request
source repair.
