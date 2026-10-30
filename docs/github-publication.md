# Immutable draft-PR publication

Owners can review a publication from the mission's Publish control after the exact patch passes
isolated checks. The preview contains the repository, branch, base commit, title, description,
patch SHA-256 and verification identity. Approval binds the description as well as the patch.
Nothing is published by visiting the page, approving a plan, generating code, or passing checks.
Creating the branch/PR can trigger existing repository CI and preview deployment integrations.
The owner review explicitly discloses those external automations.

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

Acceptance progress is reported separately from passed scripts. New draft PRs require every
criterion to have either validated independent-agent evidence or an explicit owner review; the
preview remains visible while review is pending.
The worker rechecks this requirement before repository writes, including when resuming work.
An independent model review of the exact checked patch must also pass before publication. Creating a PR does not itself verify a task
or ship the app.
Remote Codex implementation, merge/deploy review and shared cloud hosting remain release work.

Automated tests use explicit provider fixtures. They cover consent and description identity,
tenancy, owner-only actions, permissions, exact checks, base movement, revocation, source tampering,
repository unlink during publication, executable modes, interruption, explicit stop and uncertain
PR creation without duplicate writes.

## Historical live verification — 27 October 2026

This run predates the task-review gate described above.

The owner completed GitHub's security check and explicitly approved App defaults requesting
Contents and Pull requests write access for future installations. The existing installation
remained restricted to the single selected Portfolio repository, and its permission upgrade was
accepted. Daftar's own durable worker then created the dedicated branch and
[Portfolio draft PR #3](https://github.com/rupeshhh007/my-portfolio-latest/pull/3).
GitHub returned one successful tree, commit, reference and PR creation. The retained mission link
survived a full page refresh. Independent read-only verification confirmed the PR was still draft,
was not merged, and its complete Git tree exactly matched the approved six-file patch applied to
base `32c2c3c0cf9d81b86e2d0f3348802a459f51e816`. Published head:
`dfcdbd99bdd9d5fa1e6b729042c76e425e8de488`.

The proposal still reports 13 unaddressed criteria and 0/32 human-verified criteria. Publishing a
draft does not change those acceptance states. The repository's existing Vercel Git integration also built a READY branch preview automatically
(`dpl_iL9YRWEAfi7Q2h5uMZvHRjRFfmjP`, target null). No Vercel deployment or promotion API was
called by Daftar. The latest production deployment remained on the original main commit
`32c2c3c0cf9d81b86e2d0f3348802a459f51e816`. Remote Codex execution and shared cloud hosting remain unfinished.
