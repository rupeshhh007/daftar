# Daftar Office Scene — Artwork Licensing and Attribution

## Overview
Daftar (दफ़्तर) combines hand-crafted interactive game engineering with high-fidelity architectural pixel art. This document details the exact provenance, licensing, and asset boundaries across the frontend and office scene packages.

## License
All code, procedural sprite generation algorithms, state reconciliation adapters, and interactive components in `@daftar/office-scene` and `@daftar/web` are licensed under the **MIT License**.

## Asset Provenance & Architecture Separation

### 1. Static Architectural Background Art
- **Files**: `packages/office-scene/src/assets/office_room_pixel_art.png`, `apps/web/src/assets/isometric_cutaway_pixel_art.png`
- **Provenance**: Adapted and cropped from user-supplied visual concept reference artwork (Authoritative References 01 & 03).
- **Inpainting & Retouching**: The central conference table and seating area have been retouched and inpainted to remove all pre-rendered human figures and status tags, producing a completely unoccupied architectural room. This ensures that the physical room remains unoccupied when offline or unconfigured, and serves strictly as the background layer for dynamic sprites.

### 2. Dynamic Interactive Character Sprites & Animations
- **Engine**: Procedurally generated directly onto HTML5 Canvas via `SpriteGenerator.ts` using crisp nearest-neighbor raster scaling (`TextureSource.scaleMode = "nearest"`).
- **Authoring**: Hand-crafted 16-bit / 32-bit pixel-art character silhouettes, color palettes, and animation frames authored specifically for Daftar:
  - **Frame 0 (Idle-1)**: Resting stance with natural arm positioning.
  - **Frame 1 (Idle-2)**: Subtle 1px breath bob for living presence.
  - **Frame 2 & 3 (Working)**: Typing animation with alternating hand keystrokes and monitor illumination sparks (chartreuse for Engineer, sky blue for others).
  - **Frame 4 (Waiting)**: Thoughtful hands-folded posture for approval state.
  - **Frame 5 (Error)**: Alert posture with warning indicator badge.
  - **Frame 6 & 7 (Walking)**: Dynamic stride cycle with alternating leg movements and counter-swinging arms for station mobility.
- **Role Palettes**:
  - **Manager**: Navy blazer (`#1e3a8a`), white collar, gold tie (`#fbbf24`), slick side-part hair.
  - **Product Manager**: Deep emerald sweater (`#15803d`), mint collar peek, round tortoiseshell spectacles, clipboard.
  - **Engineer**: Charcoal tech hoodie (`#18181b`), neon-chartreuse lanyard/emblem (`#d2f832`), studio over-ear headphones, messy hair.
  - **Reviewer**: Chic plum cardigan (`#6b21a8`), lavender scarf (`#e9d5ff`), hair bun, gold spectacles.

### 3. Interactive Scene Graph & Layers
- **Floor Layer**: Clean architectural background sprite rendered at 861×605.
- **Character Layer**: Independently positioned, depth-sorted (`zIndex = Y`), clickable PIXI.Containers containing visible character sprites, selection rings, status pills with live status dots, and speech bubbles.
- **Overlay Layer**: Floating Central Table Approval Bubble positioned at `(495, 305)` over the conference table with zero agent overlap.
- **Lighting Layer**: Dynamic ambient twilight shaders and shimmering neon glow effects.

### 4. Typography
- **Barlow Condensed**: Designed by Jeremy Dooley, licensed under the SIL Open Font License 1.1.
- **Inter**: Designed by Rasmus Andersson, licensed under the SIL Open Font License 1.1.

## Studio redesign — 26 October 2026

The live renderer now uses `src/assets/office-studio-daylight.webp`, generated with the built-in Image Gen tool as an edit of the existing `office_room_pixel_art.png`. It preserves the room layout and seating coordinates while replacing the night palette and text-bearing surfaces. The existing source artwork's provenance above continues to apply; no new third-party stock artwork was introduced.

`apps/web/public/assets/studio/office-diorama.webp` are newly generated illustrations created for this redesign. The design brief and production prompts are recorded in `docs/design/README.md`. WebP encoding preserves their original dimensions. Character rendering and event reconciliation remain code-driven; the generated backgrounds contain no agent figures. The daylight scene does not use the former neon glow layer. The current interface uses Fraunces and Inter from Google Fonts, with the existing monospace family for code.

The variety pass adds newly generated `chat-telephone.webp`, `build-toolbox.webp` and `project-archive.webp` under `apps/web/public/assets/studio/`. These replace the repeated desk banner in production. Their prompts and interaction boundaries are recorded in the same design brief.

The folio, planner, recorder, controls and rotary directory illustrations under `apps/web/public/assets/studio/section-*.webp` are original artwork generated for Daftar with Image Gen. Prompts and asset locations are recorded in `docs/design/subsection-prompts.md`.

## Office workroom update — November 2026

`office-people.png` is a new four-person transparent atlas created with the built-in Image Gen
tool for Daftar. The scene uses seated upper-body frames and the interface uses matching full
portraits. `office-studio-refined.png` is a built-in Image Gen edit of the existing daylight room;
it retains that source's provenance and seating geometry. No new third-party stock assets were
introduced. Labels, selection, camera motion, mission progress and approvals remain native code,
not baked image content. The prior procedural sprite generator remains an asset fallback.
See `docs/office-workroom.md` for production prompts, usage and verification boundaries.
