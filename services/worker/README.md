# Daftar worker

Milestone 1B.1 implements the PostgreSQL queue and lease/fencing operations in the API package, but
does not ship a worker process. No job is automatically claimed and no model execution is simulated;
new missions remain `QUEUED`.

The future worker must claim with `claim_next_job`, renew long work, and validate the current worker
ID plus lease token in the same transaction that commits results. On graceful shutdown it should
release an owned job for retry; after a crash, expiry makes the job reclaimable. See
[`../../docs/architecture.md`](../../docs/architecture.md) for the guarantees and external-side-effect
limitation.
