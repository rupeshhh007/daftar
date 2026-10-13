# Paste into Google Antigravity — Daftar Workspace + Pixel Office

You are Daftar's principal product designer and senior frontend engineer. Build a genuinely premium web interface AND a distinct 2D pixel-art virtual office. Read `BLUEPRINT.md`, `AGENTS.md`, and the frozen OpenAPI schema in `packages/contracts` first. **Do not remove, hide, or postpone the cartoon office.** It must be a first-class part of Milestone 1.

## Product design
Name: **Daftar (दफ़्तर)**; wordmark `daftar.`. Brand: sophisticated monochrome developer tool with restrained lime accent, crisp typography, high quality component spacing and subtle motion. Avoid generic AI-generated landing pages, oversized gradients and noisy card layouts. The main dashboard should be functional and beautiful.

Provide:
- Landing/home, project list/create, project overview, mission detail, structured task list, plan approval/revision panel, agent roster, activity timeline and real connection/error states.
- A persistent navigation entry **Office**; route `/app/projects/:projectId/office` with a full-screen immersive 2D office and a prominent **Open in new window** action triggered by user click.
- Build the Office with PixiJS v8 + @pixi/react. Render a coherent original pixel art scene: planning table, engineering desks, review corner, waiting/approval area; small individualized agent sprites and readable state overlays.
- Agents must visually correspond to typed live events (manager planning, PM writing specs, waiting for approval, idle, failure, planning approved). Include `AgentDetailsPanel` showing the role, current status, mission and latest real timestamped event when clicking a sprite. Use graceful sprite transitions and an optional activity mini-timeline.
- Responsive desktop/laptop experience, accessible keyboard controls and reduced-motion preference. Fallback status view if WebGL is unavailable. The office is not required to look like the exact Guildly art: create original art or use properly licensed assets, with attributions.

## Engineering expectations
- React + Vite + TypeScript, Tailwind, shadcn/ui if appropriate. Design-system tokens, clean folder structure, good state management.
- Generate TypeScript API client/types from the Codex OpenAPI contract and call real endpoints, using snapshot fetch + SSE for live updates/reconnect. Do NOT invent undocumented API fields; communicate any contract gaps to the backend owner.
- Keep Office rendering separate from business state. Implement a deterministic `OfficeEventAdapter` that maps typed backend events/snapshot to agent state and animation triggers. No fabricated work updates, randomized task completions, or placeholder success in live mode.
- Include loading, empty, offline, failed, error and approval-pending states. Explicitly label design-only fixtures and keep them isolated to development/storybook/tests.
- Browser test the dashboard and Office side-by-side using Antigravity's browser tool; inspect at realistic laptop resolution, capture screenshots and fix spacing/overflows. Test opening the Office in a separate window and reconciling after reconnect.
- Typecheck, lint, unit/component tests and meaningful browser smoke tests. Show which checks passed, with screenshots and limitations.

## Collaboration boundaries
Own `apps/web` and `packages/office-scene`, plus UI assets and UI-specific docs. Do not edit `services/api`, `services/worker`, or backend migrations. Work on `feat/workspace-office-ui` in a separate checkout/worktree; do not edit the same tree as Codex. Wait for the foundation OpenAPI to be merged before integrating real network calls. You may start isolated UI work from frozen example payloads, but do not claim end-to-end activity is real until API integration confirms it.

Do not auto-merge. Deliver a complete working frontend branch with screenshots, tests and a clear integration handoff.
