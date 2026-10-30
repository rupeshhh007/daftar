# Isolated project checks

The verification worker applies an immutable source proposal to the pinned repository archive and
runs the project's configured checks in Vercel Sandbox or an isolated local Docker Desktop VM.
This Node verification path does not publish, deploy, create a PR, or prove product acceptance.

## Activation

Apply migrations and configure the existing team server first. The execution worker is disabled
by default. The Vercel connector used by Codex is not a credential that Daftar's independent backend
can borrow. An operator must provide a Vercel server token directly through the hidden local helper,
never through chat or the browser application. Use the intended team scope and a bounded expiry.
The helper validates the existing workspace configuration and verifies the selected team's identity
and Hobby billing before saving the ignored `.env.team.local` atomically with mode 0600. Personal
account billing and default-team preferences do not establish the execution team's billing plan.

```sh
.venv/bin/python scripts/configure-execution.py --team-id <Hobby-team-id> --project-id <Daftar-project-id>
```

The selected pilot project is `daftar`, ID `prj_iw43QJh1fIfgSZsq4K6rc1GMf6Dx`, under
`team_M6oZUKogdTNiDzQxYRAC9H9c`. Restart the team API and run:

```sh
.venv/bin/python scripts/run-team-verification.py
```

Each Vercel sandbox creation rechecks free-tier team metadata and fails closed if the plan is paid
or cannot be established. No plan upgrade or paid-overage fallback is implemented. Hobby quota
exhaustion is a provider failure, not permission to spend. A new code proposal does not automatically
launch verification: an owner must explicitly consent to transferring the pinned source/assets and
patch to Vercel, then click Run checks. Members can inspect retained evidence. Source-transfer
consent is recorded with the requesting user, timestamp, patch digest and attempt.

## Local Docker alternative

On a Mac with Docker Desktop running, the operator may select `DAFTAR_EXECUTION_BACKEND=local_docker`
in the ignored server environment, apply migrations, and restart the team API and verification
worker. The worker uses only the local Docker Desktop socket and a pinned Node image. If the image
is missing, it pulls that fixed official digest before creating the sandbox. It does not mount
host files or the Docker socket into the sandbox. The image
runs in Docker Desktop's VM with a read-only root, an unprivileged user, bounded CPU, memory, PID
count and lifetime. Only manifests enter while a private registry-only proxy is available. The
worker disconnects and verifies all sandbox networks before uploading source or executing project
scripts. Local checks require this Mac and Docker Desktop to stay running; they do not provide
shared hosted execution. Mission and check records pin the execution backend displayed at consent,
and a worker will not pick up attempts authorized for another backend.

## Source and network boundaries

The GitHub installation/repository, requester membership, approved plan and immutable patch are
validated. GitHub's archive redirect is constrained to the same repository/commit on HTTPS
codeload.github.com; GitHub authorization headers are not forwarded. Signed archive URLs are not
logged. Archives are parsed in memory, never extracted on the host. The compressed archive is capped
at 50 MB, decompression is bounded, retained source at 100 MB, individual files at 10 MB, and at most
2,000 files are retained. Symlinks, special entries, traversal, malformed archives and mismatched
before-text fail. Executable file permissions are preserved, and the changed text must regenerate
the exact retained patch. Secret/generated paths are excluded and recognized credential patterns rejected;
this is not an exhaustive secret scanner. Keep credentials out of committed source.

A Vercel sandbox has two vCPUs/4 GB; the local Docker sandbox has four vCPUs/3 GB.
Local project commands have a five-minute deadline. Frozen dependency installation may use
up to 7.5 minutes of the same ten-minute sandbox lifetime; the remaining total lifetime still
caps every command. Timed-out commands retain bounded, redacted output and never imply that
later checks ran.
Both backends have no published ports and no persistence.
Vercel and GitHub tokens remain outside the VM. First only package manifests/lockfiles are uploaded.
Dependency installation has npm-registry-only outbound access, disabled package lifecycle scripts,
and disabled pnpmfile hooks. Then outbound access is denied before the full patched source is
uploaded. Project scripts execute with CI enabled and no application secrets. Projects requiring
private registries, install-time external downloads, build-time remote services/secrets, unsupported
package managers, or larger archives may fail and must report the concrete limitation.

Supported projects have package.json, a build script, and an npm or pnpm lockfile. The worker runs
existing typecheck, lint, test and build scripts in that order, after dependency installation. It
never invents missing test scripts. PASSED means the configured commands exited zero; if no test
script exists, the Build page reports tests not configured. It does not automatically verify task
criteria from a successful process exit.

## Durability and review

Requests are idempotent and project launch is serialized. A database queue, leases and heartbeat
track actual work. Command identity is saved before polling; unknown outcomes never cause an
automatic replay. Cancellation fences results and requests sandbox stop. Interrupted leases are
marked interrupted; the worker attempts cleanup, and the fixed provider lifetime bounds cleanup
failures. Logs are bounded, rendered as text and retained with exit codes and the immutable patch
identity. Prior attempts remain available. Authorization and CSRF apply to every route; responses
use the existing no-store policy. Verification events share the real mission/office journal.

## Verification status

A real empty infrastructure sandbox passed a Node/filesystem/outbound-block smoke test on
26 October 2026 and was stopped. This did not execute Portfolio. Automated tests use explicit provider
fixtures and verify source filtering, exact patch matching, free-tier restrictions, credential
separation, consent, tenancy, command results, cancellation and recovery. Live repository verification
is activated using Daftar's own server credential. The owner approved the pinned Portfolio source
transfer and lint/build attempt on 26 October 2026. Dependency installation, lint and production
build passed with exit zero and retained logs. The sandbox was stopped. No test script exists, and
no browser acceptance criterion or repository publication is implied by these results.


The final live attempt completed automatically through Daftar's own worker, including source
upload, dependency installation, lint, build, log retention and sandbox stop. No manual command
status requests were needed for that attempt.

Local implementation verification: 241 backend tests and 122 frontend tests passed, with one
explicitly opt-in billable provider smoke skipped. Strict Python/TypeScript checks, lint, production
build, generated-contract consistency and isolated migration rollback/re-upgrade/drift checks passed.
A real pinned Portfolio archive was prepared locally: 50 filtered files, approximately 2 MB, with npm
lint/build scripts and no test script. The first attempt exposed transport incompatibilities before
commands ran; gzip uploads and command-completion polling were corrected with regression tests.

## Isolated browser evidence

Recognized Next.js projects with `next start` and Vite projects with `vite preview` also
receive root-route browser checks at mobile (390px), tablet (768px), and desktop (1440px) widths.
The worker installs pinned Playwright/Chromium packages with scripts disabled before uploading
source, then denies outbound network. A trusted helper starts the app on sandbox loopback only;
no port is published. HTTP errors, uncaught page errors and document overflow fail the browser check.
JPEG screenshots are bounded and retained privately even for a failed layout check when available.
Membership is revalidated when each image is requested. The in-mission viewer supports zoom and
scrolling. External API calls and remote assets are blocked; authenticated routes, every product
interaction and semantic acceptance criteria are not established by these root-route captures.

The mission controller can queue checks under explicit bounded owner consent. Standalone checks
remain available outside an active controller. Its first attempt can reuse a ready patch without
another model call. See [mission-autopilot.md](mission-autopilot.md).

On 27 October the retained Portfolio patch also passed the three-viewport root-route capture.
Images and command evidence were retained privately; sandbox cleanup completed. This is isolated
responsive evidence with external services blocked, not full interaction acceptance.
