# Daftar launch audit · 25 December 2026

**Recommendation — invite-only pilot.** The deployed baseline was `b8a190a`. A signed-in owner could reach Projects and Chat. Their workspace had no projects and the assistant needed configuration. The observed session alone does not establish which login method completed.

## Outstanding launch risks

| Priority | Finding | Release check |
| --- | --- | --- |
| P0 | Email sign-in hit the identity provider's sending quota. Daftar shares the project with another application. | Configure a verified transactional sender or a dedicated identity project. Confirm delivery, callback, expiry and resending with independent owner and invitee accounts. Coordinate changes with the other app. |
| P0 | Render returned HTTP 503 on initial landing requests before responding successfully. The free instance can sleep with its workers. | Before advertising continuous availability, provision always-on capacity and verify startup after idle, worker heartbeats and queued-job recovery. Client retries cannot repair a request that never delivers HTML. |
| P0 for agent workflows | Chat in the open workspace was disabled and explicitly required setup. | Connect an authorized provider through Team → Connections, confirm a worker is online, then rehearse one approved low-cost mission and verify its persisted result in both windows. |
| P1 | A live provider callback with a second account, invitation acceptance and revocation were not rehearsed against production. | Verify the invitee sees only shared resources and loses access on removal. No production invitations or access changes were made in this audit. |
| P1 | Docker was unavailable locally. No billable Gemini call, live PR creation or deployment of generated user code was exercised. | Run the two opt-in worker checks on a configured runner. Rehearse a disposable repository before enabling publication for real users. |

## Fixes in the release candidate

| Priority | Reproduced problem | Change |
| --- | --- | --- |
| P0 | Adding a reference triggered the enclosing form and could queue a mission without its path. | Move the path form outside the mission form into a native modal. Test that only explicit submission creates a request. |
| P1 | Edits made during submission could disappear on success. Overlong prompts reached the server. | Lock prompt and attachment editing while saving. Validate the complete 20,000-character request including references and retain the original draft on rejection. |
| P1 | A failed sign-in options request silently hid GitHub. An incomplete invitation could lead to rejected login requests. | Add a retry action and reject incomplete invitation links before requesting authentication. |
| P1 | A temporary server error left session loading at a manual retry screen. | Retry transient gateway errors with existing bounded backoff. No write requests are replayed. |
| P1 | Chat's Connections link opened People. | Link directly to the Connections tab and preserve the tab in the URL. |
| P1 | An unavailable workspace module could leave a blank screen. | Provide a reload action. Load workspace code after the sign-in gate and defer canvas rendering until Office opens. |
| P2 | Titles cut through words and emoji. Sample IDs could overwrite the live Office preference. | Generate longer, Unicode-aware titles, preserve full request text and keep preview IDs out of the live preference. |

## Verification scope

Public Chromium checked the landing page and signed-out routes for Projects, Chat, Build, Team and Join at 320, 390 and 1440 pixels. Warm responses returned 200 with no horizontal overflow. GitHub navigation reached the provider. No live projects were created or changed.

Local browser checks used a production-mode frontend, FastAPI, PostgreSQL and controlled provider fixtures. The review scenario covered owner and member views, a retained patch, revision comparison, posting a comment, saving a criterion, reloading, replaying an earlier event while new events arrived, returning to live and following an inbox link on mobile. These fixtures do not establish that hosted providers are connected.

## Final local results

- 748 tests passed across API and worker (484), web (253) and Office (11). Two opt-in checks skipped. Type checks, lint, production build, fresh migrations and contract regeneration passed.
- One additional Chromium integration scenario passed. It included incomplete invitation handling, session recovery after HTTP 503, reloading after a blocked workspace script, opening Connections, rendering the Office canvas and sending exactly one mission with its reference path. Six authenticated mobile views showed no horizontal overflow. Two font requests were interrupted during the reload test.
- The initial JavaScript entry fell from 899.49 kB to 219.83 kB (70.20 kB compressed). This measures the entry file, not total transfer across all routes.
