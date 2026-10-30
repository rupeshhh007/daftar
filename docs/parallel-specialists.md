# Engineering specialists

The mission start dialog offers **Parallel specialists (up to 2)**. This choice is
pinned to the autopilot run and its builds. Existing runs remain serial.

Each approved engineering task receives a separate provider context and durable
execution record. Specialists select source and a write scope, then generate only
their assigned task. Independent tasks can overlap; approved dependencies and
read/write conflicts run in task order. Shared read-only files do not force serial
execution. Later tasks receive earlier changes, while the original commit remains
the base of the final patch. New or unsupported non-engineering prerequisites stop
the run with an explicit error rather than being treated as completed work.

Each specialist uses at most two model requests per build attempt. Source, file,
patch and attempt limits still apply. The team API and Office expose persisted
states and live leases. An expired lease says disconnected; a proposed change is
not a completed acceptance criterion. Cancellation fences late provider results,
and failed tasks block remaining work. Interrupted builds require a new attempt.
Rechecking the exact retained patch keeps the originating specialist records,
marked as retained proposals with no live activity. Changed patches cannot inherit
those records. Unpinned Office windows follow live worker missions and switches
from other windows; an explicit `runId` link remains pinned.

The integrated patch must pass the existing isolated checks and independent
review. The owner then sees the retained diff, review and change summary before
deciding whether to publish a draft PR. Specialists cannot approve themselves,
write to GitHub, merge or deploy.

Regression coverage includes actual concurrent fixture calls against PostgreSQL,
dependency handoffs, shared-file serialization, scope rejection, cancellation,
tenant isolation and Office connection state. These are labelled provider
fixtures, not a live parallel Portfolio rehearsal.

## Live rehearsal

Portfolio mission `bc94745d-7ea8-49cf-a25d-32e2cd0311ef`, approved plan
`a9fd9666-7838-41a1-93a7-6ab72103b150`, source build
`90eebd0c-6580-4ab8-ae8b-87ef5c897b6c` used the connected Codex account.
Its two engineering specialists had no dependency edges and wrote separately to
`app/page.tsx` and `README.md`. Persisted task events 56/57 show both RUNNING before
events 60/61 show either PROPOSED. The combined two-file patch passed the source
and task-coverage validators and was handed to isolated verification.

The first live generation exposed incomplete criterion coverage and was rejected;
the specialist prompt now supplies the exact assigned task and zero-based criterion
indices. A live plan revision also removed contradictory global file restrictions.
The first verification then hit its dependency-install deadline under concurrent
local test load. A fresh check of the retained patch was requested; neither that
timeout nor source generation counts as an end-to-end pass or owner approval.
