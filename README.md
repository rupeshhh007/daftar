# Daftar · दफ़्तर

Daftar is a workspace for reviewing AI-generated code changes. Connect a GitHub repository, describe a task, and follow the proposed change from a versioned plan to a draft pull request.

[**Open Daftar ↗**](https://daftar-team.onrender.com/) · [Local setup](docs/development.md) · [Architecture](docs/architecture.md) · [Event delivery](docs/events.md)

![Rehearsal comparing two mobile layouts with a failed horizontal fit check](docs/screenshots/showcase/rehearsal.png)

*Rehearsal running locally with a sample storefront. The screenshots below also use sample data.*

## Review a change

1. **Plan.** Write a mission and review the proposed tasks and acceptance criteria. Request changes or approve a specific version.
2. **Build.** Authorize a run against a pinned repository revision. Inspect the resulting patch, command output and independent review.
3. **Rehearse.** Open **Checks → Open Rehearsal** on a build with browser captures. Switch between widths, compare attempts and copy failed checks into repair notes.
4. **Publish.** The workspace owner can authorize a GitHub draft PR separately. Approving the plan alone never publishes code.

On supported projects, Chromium captures the root page at **390, 768 and 1440 px** with external services blocked. Rehearsal pairs captures from matching widths across attempts. A first attempt shows a single capture. Older runs may lack per-width results. These are saved screenshots, not a live production session.

| Project dashboard | Live Office |
| --- | --- |
| [![Habit Tracker dashboard with a plan awaiting approval](docs/screenshots/showcase/workspace.png)](docs/screenshots/showcase/workspace.png) | [![Office preview with agent desks and assigned tasks](docs/screenshots/showcase/office.png)](docs/screenshots/showcase/office.png) |
| Review a plan and track missions. | Follow the same project state in a separate window. |

## How it works

| Layer | Implementation |
| --- | --- |
| [Web](apps/web) | React and TypeScript render project state and reconnect to the server-sent event stream. |
| [API](services/api) | FastAPI checks workspace access and records plans, approvals and ordered events in PostgreSQL. |
| [Workers](services/worker) | Workers claim jobs with expiring leases. Build, verification and review results stay associated with the patch. |
| [Verification](services/worker/src/daftar_worker/verification_worker.py) | Vercel Sandbox or local Docker runs project checks. Supported previews use Playwright and Chromium. |
| [Contracts](packages/contracts) | The frontend consumes TypeScript types generated from the API’s OpenAPI schema. |

## Run locally

For a frontend tour with sample data, use Node.js 22+ and pnpm 10.

```sh
pnpm install --frozen-lockfile
pnpm --filter @daftar/web dev
```

Open [the sample project](http://localhost:5173/app/projects/10000000-0000-4000-8000-000000000001?preview=true). Preview mode uses fixtures. Running missions requires the API, PostgreSQL, workers and configured providers.

- [Set up the backend, run tests and regenerate contracts](docs/development.md)
- [Configure team authentication](docs/team-auth.md)
- [Understand hosting limits](docs/free-hosting.md)

Run `pnpm check`, `pnpm test` and `pnpm build` to verify the TypeScript workspace. Backend integration tests require a separate [test database](docs/development.md#checks).
