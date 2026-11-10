# Subsection artwork

Generated with the built-in Image Gen tool. Production assets are 1536 × 1024 WebP with alpha, encoded at quality 92. Text, controls, file references and state remain HTML/React.

Concept: `subsections-concept.png`. It guides the Files subsection layout; existing navigation, palette and tab styling remain consistent with the supplied reference. File types are TS/MD to match the repository, rather than the concept's invented PDF/PNG labels. The navigation and sample markers retain their working application behavior.

## Saved assets

- `apps/web/public/assets/studio/section-folio.webp`
- `apps/web/public/assets/studio/section-planner.webp`
- `apps/web/public/assets/studio/section-recorder.webp`
- `apps/web/public/assets/studio/section-controls.webp`
- `apps/web/public/assets/studio/section-directory.webp`

## Generation prompts

### folio

Use case: illustration-story. A production illustration for the Daftar web app, high resolution 1536x1024 landscape, tack-sharp clean editorial drawing with fine dark charcoal #272722 ink outlines and rich flat fills. Sophisticated retro stationery theme, warm cream #f5f1df uniform background exactly flat and easy to blend into web UI. Strict palette cobalt #2458df, teal #198f83, pink #e659c5, butter yellow #ede16a, cream and charcoal. Draw a single memorable object arrangement with quiet detail, fills 80% of image, generous margin. No people, robots, text, lettering, logos, numbers, UI, gradients, glow, blurry edges, fake grain or background cast shadows. Subject: a half-open cobalt blue document folio standing at a three-quarter angle with staggered cream technical papers and butter-yellow and pink divider tabs. Subtle abstract geometry on one sheet. Two pink wire paperclips rest beside it. Refined folio pockets and crisp paper edges. No office, room, desk or filing cabinet. Designed to sit to the right of a short expandable file reference index.

### recorder

Use case: illustration-story. A production illustration for the Daftar web app, high resolution 1536x1024 landscape, tack-sharp clean editorial drawing with fine dark charcoal #272722 ink outlines and rich flat fills. Sophisticated retro stationery theme, warm cream #f5f1df uniform background exactly flat and easy to blend into web UI. Strict palette cobalt #2458df, teal #198f83, pink #e659c5, butter yellow #ede16a, cream and charcoal. Draw a single memorable object arrangement with quiet detail, fills 80% of image, generous margin. No people, robots, text, lettering, logos, numbers, UI, gradients, glow, blurry edges, fake grain or background cast shadows. Subject: a charming teal and cobalt portable reel-to-reel tape recorder with two cream circular reels, tiny pink control keys and one butter-yellow cable loop, accompanied by one small roll of cream graph paper with an abstract cobalt waveform line. Stationary, no motion effects. This is a metaphor for a project event history. No invented activity or UI, no words. Designed to sit beside a readable event timeline.

### planner

Use case: illustration-story. A production illustration for the Daftar web app, high resolution 1536x1024 landscape, tack-sharp clean editorial drawing with fine dark charcoal #272722 ink outlines and rich flat fills. Sophisticated retro stationery theme, warm cream #f5f1df uniform background exactly flat and easy to blend into web UI. Strict palette cobalt #2458df, teal #198f83, pink #e659c5, butter yellow #ede16a, cream and charcoal. Draw a single memorable object arrangement with quiet detail, fills 80% of image, generous margin. No people, robots, text, lettering, logos, numbers, UI, gradients, glow, blurry edges, fake grain or background cast shadows. Subject: an open cream spiral-bound project planner, cobalt cover and binding, with pink and butter-yellow index tabs, a teal mechanical pencil lying diagonally alongside it. Pages have only sparse fine geometric lines and three empty square checkboxes, no checkmarks, no writing. Slight three-quarter perspective, composed and spacious. No completed task or success claims. Designed for a mission plan and tasks section.

### controls

Use case: illustration-story. A production illustration for the Daftar web app, high resolution 1536x1024 landscape, tack-sharp clean editorial drawing with fine dark charcoal #272722 ink outlines and rich flat fills. Sophisticated retro stationery theme, warm cream #f5f1df uniform background exactly flat and easy to blend into web UI. Strict palette cobalt #2458df, teal #198f83, pink #e659c5, butter yellow #ede16a, cream and charcoal. Draw a single memorable object arrangement with quiet detail, fills 80% of image, generous margin. No people, robots, text, lettering, logos, numbers, UI, gradients, glow, blurry edges, fake grain or background cast shadows. Subject: a beautiful compact cobalt-blue analog control box with three cream knurled rotary dials of varying sizes, a pink toggle switch, a small butter-yellow slider and a neatly coiled teal cable. Fine charcoal outlines, tactile but flat graphic object rendering, not photorealistic. No scale lettering, digits, indicators, active lights or UI. A distinctive workspace settings metaphor. No toolbox, room or computer.

### directory

Use case: illustration-story. A standalone production illustration for Daftar's agent directory. A small elegant teal rotary index-card organizer viewed at a three-quarter angle, cobalt circular side wheel, a fan of blank cream index cards with alternating pink and butter-yellow divider tabs, a single pink paperclip beside it. NO names, faces, portraits, writing, letters, digits, labels or UI on the cards. Crisp fine charcoal #272722 ink outlines, sophisticated retro stationery editorial style, flat rich cobalt #2458df, teal #198f83, pink #e659c5, yellow #ede16a fills. Original charming clean object, not a file cabinet or office or monitor. Landscape 1536x1024, object fills 80 percent frame with generous clean margins, centered. True transparent background alpha, no background color, floor, cast shadow, gradient, glow, noise, people, robots, text or logo. Preserve intentional cream paper surfaces as solid. High resolution, extremely crisp clean edges. This sits beside a clickable directory of real agent names; the art must not pretend to contain real data.

## Background extraction prompt

Use case: background-extraction. Production website asset cleanup. Remove only the cream background, including all exterior paper-colored backdrop and exterior cast shadows, to true transparent alpha. Keep the illustrated object, its intentional cream paper or dial surfaces, ink outlines, colors, perspective, details, resolution and framing exactly as supplied. Do not redraw or add anything. Keep all object interiors solid. Preserve all paperclips, cables and pencil details belonging to the illustrated object arrangement. Tack sharp edges with smooth clean anti-aliasing on transparency, no halo.

## Component decisions

- Files uses an open reference index, thin rules, colored folders and a folio. It identifies repository references without claiming to browse or validate live files.
- Missions uses a planner and ruled index; the mission inspector has separate, working Plan, Tasks and Activity panels.
- Activity uses real project events and a searchable timeline with a stationary recorder illustration. Animation never represents background execution.
- Settings uses persisted project identity and creation date, a copy control and a real destination for build settings. Hard-coded model claims were removed.
- Agents uses a rotary directory illustration before selection and a dossier sourced from the selected agent afterward.
- Redundant subtitles, roadmap labels, slogans and repeated section headings were removed. Safety-relevant permissions, real statuses, sample markers and user-authored content remain.
- Section, drawer and modal entry motions use brief opacity/transform transitions; disclosures animate where native support exists. Reduced-motion preferences disable those effects.


Revision feedback remains intact when switching mission tabs. Live mission content is shown only after the current mission fetch succeeds, so preview content cannot appear under a live header. Mobile tab strips keep the selected section visible; the mission plan and approval controls precede decorative artwork on small screens.
