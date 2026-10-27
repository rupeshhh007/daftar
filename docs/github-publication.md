# Immutable draft-PR publication

Owners can review a publication from the mission's Publish control after the exact patch passes
isolated checks. The preview contains the repository, branch, base commit, title, description,
patch SHA-256 and verification identity. Approval binds the description as well as the patch.
Nothing is published by visiting the page, approving a plan, generating code, or passing checks.

The GitHub App must have Contents and Pull requests write access on the selected repository.
Sign-in remains separate. The pilot's read-only installation is a live activation gate, not a
silent permission upgrade. The app does not request workflow or administration permissions.
Selected repository sharing, active installation, current membership and owner authority remain
required. Private-repository draft PR availability also depends on GitHub's account capabilities;
a refusal stops the job without upgrading the account or falling back to a ready-for-review PR.

One persisted publication exists per build. Its worker runs in the existing verification process,
uses server-side GitHub credentials, and verifies the immutable patch, check, actor and repository
before each stage. It preserves executable file modes, rejects symlinks/unsafe paths and mismatched
before-text, and creates an independent `daftar/mission-<build-id>` branch. The base branch must
still match the pinned commit. It never updates an existing branch to a different commit, merges,
deploys, runs GitHub shell commands, or alters workflow files.

Git object creation is followed by branch and PR reconciliation. A timeout or expired lease stops
at NEEDS_INPUT. Explicit resume rechecks access and inputs, looks for the same branch and PR,
and does not blindly replay a PR creation. Stop fences subsequent steps; an in-flight provider
write or already-created branch/PR can remain and is reconciled on resume. No automatic remote
deletion is attempted. PR links are constructed from the validated repository and returned number.
State changes and mission events commit together.

Acceptance progress is reported separately from passed scripts. A draft may contain incomplete
criteria; the description preserves that fact. Creating a PR does not verify a task or ship the app.
Remote Codex implementation, merge/deploy review and shared cloud hosting remain release work.

Automated tests use explicit provider fixtures. They cover consent and description identity,
tenancy, owner-only actions, permissions, exact checks, base movement, revocation, source tampering,
repository unlink during publication, executable modes, interruption, explicit stop and uncertain
PR creation without duplicate writes. The owner approved the additional permissions and concrete Portfolio draft. GitHub currently
requires a fresh two-factor sudo confirmation before its App settings can be changed. Live
publication remains unverified until that authentication step and the permission update complete.
