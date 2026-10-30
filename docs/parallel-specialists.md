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
Cold dependency installation exceeded the original five-minute stage window.
Its stage budget now permits 7.5 minutes while preserving the ten-minute sandbox
expiry. Timeout output is retained and redacted. The retained patch was rechecked
without new source generation.

Final retained build `a9dd8ca8-467f-4797-8215-dcf5e0f8abd1` passed dependency setup,
browser runtime setup, lint, production build and root-route browser checks at
390, 768 and 1440 pixels. Independent review returned PASS after its evidence
payload was corrected to include the actual command arrays and exact patch/check
identifiers. The owner-facing Tasks view shows 2/2 and 2/2 engineering criteria
and 3/3 reviewer criteria **reviewed by agent**. No human acceptance was fabricated,
and no draft PR was published. The final owner publication decision remains open.
