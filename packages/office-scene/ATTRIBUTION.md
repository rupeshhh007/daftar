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
