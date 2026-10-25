# Daftar studio design

The supplied reference informed the teal, cream, ink outlines, coloured tabs and offset edges. Its Python content was not used as product copy. The application keeps real project, mission, approval and event data, with explicit sample notices.

## System

- Paper `#f5f1df`, ink `#272722`, teal `#198f83`, cobalt `#2458df`, pink `#e659c5`, yellow `#ede16a`.
- Fraunces display type; Inter for controls; existing monospace for code.
- Teal navigation rail; cream working canvas; thin dividers and project rows; colour reserved for navigation, actions and state.
- Native text, forms, navigation and controls. No screenshot-based interfaces.
- No decorative slogans, fabricated user profiles, redundant project metadata or invented project lifecycle statuses.
- Error messages, permissions, user-authored descriptions and sample-data notices remain visible.
- Full office, separate window, accessible list view, agent inspection, map and reduced motion remain available.

`workspace-concept.png` records the initial visual direction. Production uses actual project names and statuses instead of the concept's illustrative content. The preview notice and full lifecycle filters appear only in explicit sample mode. Live mode keeps a neutral Workspace status because the project API does not supply lifecycle status.

## Artwork

Generated with the built-in Image Gen tool on 26 October 2026. Delivered as WebP at original dimensions; no new project dependencies. The current artwork is about 1.5 MB combined. Each main workspace now uses a different illustration and composition.

| Asset | Use |
| --- | --- |
| `apps/web/public/assets/studio/chat-telephone.webp` | Chat prompt desk and Chat preview tab |
| `apps/web/public/assets/studio/build-toolbox.webp` | Build launch sheet and Build preview tab |
| `apps/web/public/assets/studio/project-archive.webp` | Projects archive and Projects preview tab |
| `apps/web/public/assets/studio/office-diorama.webp` | Entry page and dashboard office illustration |
| `packages/office-scene/src/assets/office-studio-daylight.webp` | Live Pixi office environment |

The telephone, toolbox, archive and office diorama are newly generated assets. The live office background is a generated edit of the existing room illustration, preserving furniture positions for the current character coordinates and navigation graph. Existing provenance for that input remains in `packages/office-scene/ATTRIBUTION.md`. Existing character sprites remain dynamic and event-driven; the backgrounds contain no rendered agents.

## Production prompt set

### Studio banner — superseded first pass

Use case: illustration-story. Production website artwork for Daftar, wide panoramic editorial illustration, aspect 3:1. A quiet creative engineering studio, straight-on flat graphic scene: large leafy teal houseplant on left, cream desk across lower part, cobalt blue monitor center-right, pink articulated desk lamp, butter yellow curved chair, pencil cup and a few stacked notebooks, thin bookshelf on right. Warm cream #f5f1df solid background. Dark charcoal #272722 fine ink outlines, hand-drawn 1970s stationery graphic style with clean flat vector-like fills, tiny imperfect print character. Palette strictly cream, teal #198f83, cobalt #2458df, pink #e659c5, yellow #ede16a. Charming and sophisticated, not corporate clipart. No people, no robots, no text, no UI, no borders around the image, no gradients or faux paper noise. Crop composition to a wide banner. High quality practical illustration, restrained spacious arrangement.

### Office diorama

Use case: stylized-concept. Create an original pixel art scene for Daftar website, a square-ish landscape 4:3 image. A beautifully detailed isometric cutaway of a tiny creative engineering office on solid warm cream #f5f1df background. Original 32-bit pixel art, crisp deliberate square pixels, no blur, no smooth 3D rendering. Teal back walls and plants, butter yellow floor, cobalt blue screens and desk drawers, pink chairs and desk lamps. Include four empty workstations, central round planning table with papers, bookcase, large leafy plants, rug and coffee nook. No people or characters, no text, no logos, no UI. Dark ink outlines and pleasing cozy editorial retro palette. Composition fills 85 percent of image, no unnecessary margins. This is decorative artwork for website landing screen, must not depict fake live work or success. Carefully designed attractive studio diorama, no gradients, no glow.

### Live office background

Use case: style-transfer. Edit this actual production pixel-art office background to match a brighter editorial stationery design. Preserve EXACT room layout, camera angle, aspect ratio, central table footprint and all four chair positions, left glass meeting room, top couch lounge, right coffee nook, bottom entrance, doors, wall placement and walkable aisles. Characters will be overlaid by a real live renderer; no characters or people in this background. Remove ALL lettering, words, slogans, labels and tiny text throughout the entire picture: posters, whiteboards, walls, door mats, neon signs. Replace text-bearing surfaces with simple abstract geometric art in teal, cobalt blue, pink, butter yellow. Replace the central top neon daftar sign with a simple framed abstract four-square artwork, no text. Recolor existing office into a cohesive sunny day palette: rich teal walls, warm cream plaster and paper, pale honey/butter floor, cobalt desk accents, pink upholstered chairs and lamps, lush teal green plants. Eliminate gloomy orange night lighting, dark charcoal walls and neon glow. Keep crisp original pixel-art style with ink contours and generous clarity. Sophisticated clean crafted retro illustration, not a photograph or a smooth 3D render. Keep furniture positions and central table scale identical so our existing character coordinates and collision map remain correct. No UI, no overlays, no text anywhere.


## Variety and interaction pass

The repeated desk banner was removed from the application. Chat uses paper prompt slips beside the telephone, Build uses a launch sheet beside its toolbox, and Projects uses an archive masthead above the index. The landing window has four keyboard-accessible tabs with matching artwork and destinations. The office remains a live pixel scene.

- Prompt slips insert an editable prompt and focus the composer. They never submit or start generation automatically.
- Project sorting offers recent-first and alphabetical order, preserves filters and leaves backend data unchanged.
- The Build launch sheet uses the existing repository selection, registration dialog and approval-gated build flow. It replaces duplicated empty-screen controls.
- Tab selection responds to clicks, arrow keys, Home and End, with explicit selected state and focus.

### Telephone prompt

Use case illustration-story. A standalone production illustration for Daftar's chat workspace, square composition, NOT a desk scene, no monitor, no plant, no room. A delightful sculptural cobalt blue vintage rotary telephone, curved bubblegum pink receiver resting slightly off hook, coiled ink cord, two warm cream folded conversation paper slips floating above the receiver, small butter yellow four-point star next to phone. Bold clean black ink contours, flat retro editorial stationery / 1970s graphic illustration, refined playful hand-drawn character. Solid perfectly uniform warm cream background #f5f1df. Palette rich teal #198f83, cobalt #2458df, pink #e659c5, butter yellow #ede16a, ink #272722. Centered object fills 80% canvas with generous empty margin. No words, numbers, typography, logos, people, robots, gradients, shadows cast across the background, paper texture, UI or watermark. This illustration should look like an original memorable chat symbol rather than generic AI stock artwork.

### Toolbox prompt

Use case illustration-story. Production illustration for Daftar engineering build workbench. Wide 3:2 composition. An open cobalt blue metal cantilever toolbox with ink outlines, butter yellow inside trays, a pink screwdriver, teal adjustable wrench, compact cream circuit board with blue geometric components, neatly coiled pink cable. A large cream technical blueprint sheet with abstract circuit lines peeks out underneath toward right. A few tiny hex nuts, no extra clutter. NOT an office or desk or room or monitor. Retro 1970s editorial stationery illustration with clean black ink contours and flat graphic fills, sophisticated charming handmade print feel. Solid uniform warm cream background #f5f1df, no background gradient or noise or cast shadows. Palette only cobalt #2458df, teal #198f83, pink #e659c5, yellow #ede16a, ink #272722 and cream. Centered object fills 80 percent canvas with breathing room. No letters, numbers, words, code, logo, watermark, people, robots, UI. Make it a distinctive memorable engineering toolbox, not generic corporate stock art.

### Archive prompt

Use case illustration-story. A standalone production illustration for Daftar project archive. Landscape 3:2 composition, not a desk or room. A small vintage teal metal two-drawer filing cabinet, upper drawer open toward viewer with a fan of butter yellow, cobalt blue and bubblegum pink manila folders, black ink outlines. A cream notebook with a pink elastic band and small cobalt binder clip beside cabinet. One oversized cream paper sheet with abstract fine geometric diagrams peeking from a folder; no legible text. Modern retro 1970s editorial stationery print illustration, clean shapes, crafted charming drawing, crisp thin charcoal ink contours, flat graphic fills with just tiny object texture. Uniform warm cream #f5f1df background. Palette teal #198f83, cobalt #2458df, pink #e659c5, yellow #ede16a, black #272722. Object centered with breathing room, fills 75 percent canvas. No people, robots, plants, monitor, UI, typography, words, logos, watermark, gradients, noisy background or cast shadow. Memorable and simple, a sophisticated illustration of organizing projects.

## Component language

The reference's cream surfaces, teal frame, ink outlines, rounded tabs, layered pink/yellow/cobalt edges and expressive serif hierarchy now carry through to the controls. Small UI glyphs, including the two cursor arrows, are original SVGs; the existing generated illustrations remain unchanged.

- `StudioSelect` supplies the project switcher, project sort, repository and model pickers. Its menu fits the viewport, stays above panels, and renders within native modal dialogs when needed. Arrow keys, Home/End, typeahead, Enter, Escape and Tab preserve familiar selection behavior.
- `SearchField` uses a rounded search bar, colored focus rail, explicit clear button and Escape-to-clear. Focus remains in the search field after clearing.
- Folder-tab project rows, dashboard tabs, mission ledgers, approval sheets and compact status stamps share materials without repeating the same card shape everywhere.
- Build dialogs use native focus containment, Escape dismissal and focus restoration. Submitting build forms resist accidental dismissal.
- Chat and mission composers use editable prompts with intentional focus. Conversation model identifiers and agent role descriptions were removed from repeated rows; the active model and agent details remain available in their dedicated controls.
- Mouse cursors use cream and yellow ink-outlined arrows on fine pointers. Text entry and disabled controls retain their expected cursor states. Motion respects reduced-motion preferences.
