# Daftar — Repository Instructions for Coding Agents

Read `BLUEPRINT.md` (or `docs/architecture.md` after copying into the repository) before changing code. The UX must include **two first-class surfaces**, a professional dashboard AND a live pixel-art office opening in a separate browser window. Both show the same persisted backend state.

## Never compromise
- No fake agent activity or predetermined success screens masquerading as live work. Component-only fixtures must be labeled.
- No raw model internal reasoning exposed to end users.
- No shell commands/GitHub writes in milestone 1, except the owner-authorized Milestone 1C local
  Codex runner may execute approval-gated commands inside its dedicated isolated worktree. That
  exception never permits automatic commit, push, deploy, GitHub credentials, or tool network access.
- No credential in browser JS, Git, logs, screenshots or committed env files.
- No bypass of type checking, tests, database constraints, approval checks, or lint to claim completion.
- Do not add broad dependencies when simple established approaches suffice. Prefer clear code to clever abstractions.
- Do not infer background execution just because an animation is playing.

## Collaboration
- Codex owns `services/api`, `services/worker`, `infrastructure`, backend migrations/tests, and OpenAPI source schemas.
- Antigravity owns `apps/web`, `packages/office-scene`, UI assets, interaction tests, visual polish.
- `packages/contracts` should be generated from OpenAPI after schemas are stable; do not hand-edit generated files in conflicting branches.
- Use separate branches/worktrees. Never allow two assistants to edit the same working tree or shared files simultaneously.
- Keep PRs small and scoped, but do not create meaningless commits to inflate a count.
- Each PR must explain functionality, actual tests executed, limitations, and screenshots for UI changes.

## Quality bar
- Real API/DB/agent workflow for milestone 1.
- Reliable event ordering and SSE reconnect semantics.
- Valid state machine and idempotent approval decisions.
- Loading, empty, error, offline and pending approval UI states.
- Full-screen Office plus **Open in new window** interaction.
- Original/licensed sprite artwork; note licensing.
- Accessible UI, reduced motion and asset fallbacks.
