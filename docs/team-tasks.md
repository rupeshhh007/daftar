# Team task handoff

The mission Tasks view supports human ownership and shared discussions in authenticated team mode.
These are separate from the plan's agent role and evidence-backed acceptance criteria. Assigning a
teammate or posting a comment does not mark a criterion complete or launch generation/execution.

Owners may assign any current workspace member or release a task. Members may claim an unassigned
task and release their own task. They cannot replace another teammate or assign someone else.
Assignments use optimistic revisions, with a conflict requiring refresh. Repeating an already
satisfied assignment is idempotent. Membership removal serializes with assignment changes, clears
the removed member's assignments, increments revisions and emits actual task events.

All members can read and post task comments. Text is trimmed and limited to 4,000 characters, rendered
as plain text, and saved with its author and timestamp. A per-task/per-author request identity makes
retries safe. Reusing that identity with different text fails. The UI preserves failed drafts and
their request identity. Comments are immutable in this release; edit/delete is not implemented.
Discussion is loaded on demand, in pages of 50 with scoped, stable timestamp/ID cursors. Earlier
pages can be requested without duplicating rows. Comments remain attached to the original plan
version; assignments to superseded plans are rejected.

Authorization, CSRF, no-store responses and workspace boundaries reuse the team API. Assignment and
comment events use the same task.updated mission journal as criterion reviews, so dashboard and
office surfaces refresh from persisted changes. No activity is simulated. The API batches plan
ownership/member metadata; unopened discussions do not fetch comments.

Migration 8c24b53ac219 adds nullable ownership, assignment revisions and task_comments. Its rollback
refuses to discard existing collaboration. Migration round-trip and schema drift checks were run
against an isolated database. Integration tests cover membership revocation, assignment conflicts,
tenancy, comment idempotency and cursor scope. UI tests cover claiming, failed-draft retries and a
comment response racing with a shared event refresh. Two-account live rehearsal remains pending.
