# Office workroom

The Office is a second view of persisted project work. Its purpose is to locate an agent,
inspect the tasks assigned to its role, follow the current mission, and reach the existing
review/approval flow. Opening a separate window preserves sample mode; live work follows the
mission selected in another window unless an explicit run ID pins it.

The room has native, selectable agent labels, generated people and a quieter studio background.
Camera focus eases over 280 ms and respects reduced motion. Zoom and fit controls are available
in room mode. List mode and WebGL failure show each agent once with the same selection behavior.
Preferences use the shared native modal for keyboard dismissal and focus containment.

The mission desk loads task progress and autopilot metadata together. Every expected criterion
must be present with a distinct valid index before a task receives a tick. Agent review and human
verification retain different labels. The final review handoff requires passed checks and a
completed passing independent review. It navigates to the existing mission; it never publishes
from the Office. Specialist proposals belong to that mission's latest attempt, rather than an
unrelated project-wide attempt. Late responses are fenced when the selected mission changes.
On connection loss the Office stops showing active work or fresh completion claims. Activity is
an expandable historical event log, not simulated conversation.

## Artwork

Built-in image generation produced a design concept, a transparent four-person atlas and a room
refinement. Runtime assets are in `packages/office-scene/src/assets/office-people.png` and
`office-studio-refined.png`. Character frames use the upper 57% of each atlas cell to sit behind
the existing table. Native portraits use the full cell. Procedural sprites remain the load-failure
fallback. The room refinement preserves the existing source geometry and provenance; see the
package attribution. No private repository source or user account data was used for artwork.

The design concept is illustrative; its example task titles are not runtime state. Production
prompts specified cream/teal/ink with restrained blue/yellow/pink accents, a readable mission desk,
four distinct adult pixel characters, no baked UI text, and the same seating/door/table geometry.
The room edit requested fewer plants and knickknacks, oak parquet, architectural drawings,
four laptops and realistic daylight. The people prompt requested four equal transparent cells:
teal manager, mustard product designer, cobalt engineer and pink reviewer, at a common scale.

## Verification

Automated cases cover criterion coverage, proposal versus review/verification, passing-review
handoff gates, role filtering, sample isolation, offline state, stale mission responses and
fallback uniqueness/selection. Existing lifecycle, navigation, event-adapter and pathfinding
checks remain required. Browser checks cover real Portfolio state, agent focus, task scopes,
zoom, reduced motion, keyboard dismissal and list mode. The UI does not claim hosted execution
availability; cloud provider/worker onboarding remains separate release work.

## Navigation and artwork

Office is an optional monitor of persisted work, with mission selection and direct task/review
links. On narrow screens the work desk precedes the room; hidden tabs release monitoring
connections and resume from the last applied event. Explicit reduced-motion choices persist.

`apps/web/public/assets/studio/connected-loop.webp` is original OpenAI-generated artwork
created for Daftar on 2026-11-08. The transparent paper-loop accent is decorative, contains no
text or third-party branding, and is limited to the Projects header and empty assistant state.
Missing artwork does not affect navigation or controls.
