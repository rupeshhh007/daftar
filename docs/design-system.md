# Daftar — Design System & Visual Direction (v2.0)

> "Indie-game soul, serious developer-tool discipline."

This document defines the visual system, typographic hierarchy, color relationships, component geometry, and art direction for **Daftar (दफ़्तर)**.

---

## 1. Core Brand Thesis

Daftar combines two distinct but harmonious worlds:
1. **The Editorial Command Center**: A bold, high-contrast, neobrutalist developer interface designed for hours of intense work—straight lines, legible typography, hard offset shadows on interactive controls, and disciplined chartreuse accents.
2. **The Living Pixel Office**: A warm, handcrafted 2D top-down indie-game companion office that gives autonomous AI teammates a tactile, living physical presence.

### The Brand Mark
- Written strictly in lowercase with a terminal dot: **`daftar.`**
- Primary typeface weight: Heavy/Black with tight tracking (`font-black tracking-tight`).
- Cultural badge: Devanagari stamp **`दफ़्तर`** in burnt terracotta (`#E06D53`) with a crisp black outline.

---

## 2. Color Palette & Surface Tokens

### A. Marketing & Landing (Warm Paper & Ink)
- **Primary Canvas**: Warm Ivory / Paper `#F5EFEB` (`bg-brand-paper`)
- **Primary Foreground**: Ink Black `#101114`
- **Brand Accent**: Acid Chartreuse `#D2F832` / `#C8F135` (`bg-brand-accent`)
- **Secondary Fill**: Crisp White `#FFFFFF` with ink borders
- **Cultural Accent**: Terracotta `#E06D53`
- **Muted Text**: Charcoal Grey `#5A5E6B`

### B. Workspace & Developer Interface (Near-Black & Crisp Off-White)
- **Workspace Background**: Deep Ink Charcoal `#0D0E12` (`bg-workspace-bg`)
- **Surface Panels**: Dark Slate Graphite `#14161D` (`bg-workspace-surface`)
- **Surface Hover**: `#1B1E27`
- **Dividers & Borders**: Crisp Subtle Hairlines `#242833` (`border-workspace-border`)
- **Primary Foreground**: Crisp Warm Off-White `#EDEAE5` (`text-workspace-text`)
- **Muted Foreground**: Slate Grey `#8E94A4` (`text-workspace-muted`)
- **Primary Action Accent**: Acid Chartreuse `#D2F832` with ink black text
- **Semantic Badges**:
  - *Active / In Progress*: Dodger Blue `#3B82F6` (subtle bg `#1D283A`)
  - *Awaiting Review / Approval*: Amber Gold `#F59E0B` (subtle bg `#2E2210`)
  - *Success / Completed*: Emerald Green `#10B981` (subtle bg `#0F291E`)
  - *Off-Duty / Unactivated*: Muted Slate `#64748B` (subtle bg `#1E293B`)
  - *Failure / Error*: Crimson Red `#EF4444` (subtle bg `#331414`)

### C. Living Pixel Office (Handcrafted Cozy Palette)
- **Flooring**: Warm Oak / Parquet Wood (`#7C5535` / `#946743`)
- **Walls**: Dark Timber Panel & Exposed Brick (`#382E2B` / `#543932`)
- **Furniture**: Rich Walnut Wood (`#4A2E1B`), Whiteboard Ceramic (`#EAECEE`), Charcoal Desks (`#282A30`)
- **Lighting**: Warm Amber Glow (`#FBBF24` with 25% opacity radial falloff)
- **Plants**: Lush Moss / Monstera Green (`#2D6A4F` / `#40916C`)

---

## 3. Typography Hierarchy

| Role | Font Family | Size | Weight | Line Height | Tracking |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Hero Display** | Space Grotesk / Syne | 56px–72px | Black (900) | 1.0–1.05 | -0.04em |
| **Page Title** | Space Grotesk / Inter | 28px–36px | Bold (700) | 1.2 | -0.02em |
| **Section Heading** | Space Grotesk / Inter | 18px–22px | SemiBold (600) | 1.3 | -0.01em |
| **Body UI** | Inter | 14px–15px | Regular/Medium | 1.5 | normal |
| **Small Metadata** | Inter | 12px–13px | Medium | 1.4 | +0.01em |
| **Technical / Code** | JetBrains Mono | 12px–13px | Regular/SemiBold | 1.4 | 0 |

---

## 4. Geometric & Interaction Rules

- **Neobrutalist Offset Shadows**:
  - Standard action button: `border-2 border-black shadow-[3px_3px_0px_#000000]`
  - Active / press state: `translate-x-[2px] translate-y-[2px] shadow-[1px_1px_0px_#000000]`
  - Workspace cards: Clean 1px hairlines `border border-[#242833]` without heavy rounded corners (`rounded-lg` max, never `rounded-3xl` for technical interfaces).
- **No Decorative SaaS Bloat**:
  - No purple AI glows or mesh gradients.
  - No cards nested inside cards inside cards.
  - No meaningless stat chips without actionable context.
  - The Mission Composer is always the primary visual anchor on the project dashboard.

---

## 5. Truth in Engineering Boundary

- All displayed agent states reflect real backend domain snapshots.
- When backend Phase B execution endpoints return `501 PHASE_B_NOT_IMPLEMENTED`, the UI explicitly communicates this status.
- Contract fixture preview mode is strictly labeled with `"Sample data / Preview"` tags and never silently substituted for network errors.
