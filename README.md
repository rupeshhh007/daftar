# Daftar · दफ़्तर

**A shared engineering workspace where people and AI agents build software together.**

Describe a feature in plain language. Daftar turns it into a mission with a plan, tasks and acceptance criteria. Your team can revise the plan, follow the agents as they work, inspect the code and decide what reaches GitHub.

[**Open Daftar ↗**](https://daftar-team.onrender.com/) · [Local setup](docs/development.md) · [Architecture](docs/architecture.md) · [Event delivery](docs/events.md)

![Daftar project dashboard showing a pending plan, mission progress and project navigation](docs/screenshots/showcase/workspace.png)

*The Habit Tracker sample project. The dashboard puts the decision waiting for you above the work already in progress.*

## From a feature request to a pull request

Imagine asking your team to **let people log habits offline and sync when they reconnect**. The tricky part is keeping track of what everyone agreed to, who owns each task and whether the implementation meets that agreement.

1. **Start a project.** Connect a GitHub repository, invite teammates and select the files relevant to the mission.
2. **Agree on a plan.** Review the proposed tasks and acceptance criteria. Ask for a revision if the plan misses an edge case, such as logging the same habit twice. Daftar keeps earlier versions.
3. **Coordinate the work.** Assign tasks to teammates, discuss details in context and authorize agents to work against a pinned repository revision. Follow progress in the activity timeline or open the pixel-art Office in a separate window.
4. **Check the implementation.** Inspect the patch, isolated test runs and independent review. Autopilot can retry within an attempt limit. For supported web projects, Rehearsal compares saved Chromium screenshots across attempts.
5. **Decide what to publish.** The workspace owner can open a draft pull request for the reviewed patch. Plan approval and publication are separate decisions.

| Mission planning | Live Office |
| --- | --- |
| [![Sample mission with plan version and approval controls](docs/screenshots/showcase/mission.png)](docs/screenshots/showcase/mission.png) | [![Sample office with agent desks and assigned tasks](docs/screenshots/showcase/office.png)](docs/screenshots/showcase/office.png) |
| Review a specific plan version, its tasks and activity. | See who is working on what using the same persisted project state. |

## Working with Daftar

**Projects** keep repository context, team membership and mission history together. **Chat** lets you discuss questions with a connected provider. For hands-on coding, **Build** supports supervised local Codex sessions in isolated Git worktrees. See the [runtime guide](docs/subscription-runtime.md) for setup and access requirements.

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
