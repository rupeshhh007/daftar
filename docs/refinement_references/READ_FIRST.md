# Daftar frontend visual refinement package

These are concept visual references, NOT screenshots of implemented code or production assets. The generated boards are illustrations and may include sample metrics, icons, rough lettering or invented capability names. DO NOT hard-code them into live UI. Use the project contract and real data model.

## Priority mapping
1. `01_projects_editorial_reference.png` — Projects index direction: hierarchy, grid, search, project metadata and open flow. Reinterpret contents with truthful data; do not copy sample project names/statuses/emoji literally.
2. `02_workspace_dashboard_reference.png` — Compact application workbench, deliberate typographic rhythm, readable mission rows, review panel; NOT an instruction to show fictional populated stats.
3. `03_daftar_live_hud_reference.png` — Cinematic office layout, restraint in HUD and label density, screenshot composition. Reconstruct with separate static environment AND independent character sprites.
4. `04_transparent_avatar_and_state_reference.png` — Agent identity/state portrait styling. Transparent alpha, matching scale/palette, no white square backgrounds.
5. `05_agent_movement_sequence_reference.png` — Walking as observable route and pose changes; genuine demo controls only when marked SAMPLE; not evidence of any implemented animation.
6. `06_components_and_tokens_reference.png` — UI tokens/buttons/badges/type ideas, adapt consciously rather than copying inconsistent typography.
7. `07_full_visual_direction_board.png` — Larger generated visual board from which several focused crops were taken.
8. `08_full_components_reference_board.png` — Complementary generated design system board.

## Rules
- Original landing hero / illustrated warm office art from the user's previously approved 3 reference images remains authoritative, NOT newly generated alternate marketing text.
- The feature-rich backgrounds in generated visuals are NOT sprite sheets or interactive assets. Never place visible agent figures inside the static environment background when dynamic agents are also rendered.
- Pixel styling is intentional inside the game, **not** justification to turn the operational dashboard into decorative UI.
- Crisp screen captures at 1440x900, 1280x800, 390x844, plus short animation clip are required for acceptance.
- Every control must be real, disabled with explanation, or deliberately absent. No fake timestamps, online statuses, completed coding tasks or deployed software.
- Generated imagery may contain imperfect literal text. Replace it with app-copy, semantic labels, and accurate typed backend states.
- No proprietary third-party sprite packs copied without licensing.

## Known implementation defects (reviewed at PR #2 d884c46)
- Agent portraits: PNG file faces contain white matte in screenshot. Enforce genuinely transparent RGBA assets and role mapping.
- Demo handlers in DedicatedOfficePage.tsx mutate shallow-copied nested agents. Scene also mutates positions received from React. Separate state from renderer-local pose.
- Walk route is a target-coordinate toggle; add walkable paths, arrival state, and tests.
- Office map has fixed camera 1.0x and fixed agent dots. Bind to actual renderer transforms.
- Preview timeline is fixed disconnected sample text even when scenario changes; keep scenario data coherent and strictly labeled.
- PLAN_APPROVED is falsely counted as complete implementation; instead planning approved only.
- Project list uses hardcoded Active / 4 agents / Updated recently and emoji portraits for every project.
- Inert lighting/settings/View all and preview fake invalid mission links.
- Approval and character labels visibly overlap.
- Camera after selected/scenario movement causes black letterboxing; clamp and fit.
- React context applyEvent deduplicates display only, still reapplies duplicate to agent state.
- The generated board has suggested Chat UI as a future provider-integrated mode, NOT a frontend-implemented feature today.

## Independent verifications required
1. Record a 10–20 second video of Walk to Bench and Back, with changing sprite coordinates or clearly visible start/end frames.
2. Show sample 4 idle vs sample Engineer active vs Manager awaiting approval, all controls and timeline consistent.
3. Show disconnected with no fake online status or activity.
4. Test real backend event replay/reconnect separately from preview demo.
5. Verify 390/375px mobile and keyboard-friendly WebGL fallback, pixel avatar alpha against checkerboard and dark background.
