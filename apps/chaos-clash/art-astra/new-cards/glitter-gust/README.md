# Glitter Gust
**Common • 2 elixir • Ground-only positional spell**

A cheap directional peel and finishing tool. The existing 2-elixir Tar Pit asks troops to leave a lingering hazard; this asks the caster to choose a direction and gives no persistent zone or tower chip.

| Proposed level-one tuning | Value |
|---|---|
| Radius | 2.4 tiles centered on cast point |
| Anticipation | 0.25 s; center and aim direction visible |
| Damage | 120 to enemy ground troops; 0 to structures and flying troops |
| Shove | Up to 1.1 tiles along the aim vector, clipped to lawful ground; never pushes across river, wall, or other closed border |
| Friendly / persistent effect | None |
| Unset aim | For a future one-tap UX prototype, aim toward the opposing tower in the target lane; verify that drag-to-aim remains easy with one thumb |

**Counterplay.** Disrupts Sewer Rats (124 HP, not a one-shot at equal level) and pops injured or base-level Mushroom Mob (46 HP); its death spores still resolve normally. Pick off damaged ground units or interrupt a lane surround by moving support away from a tank. Firefly Drones bypass the effect, high-HP front lines survive it and return quickly, and spreading threats defeats the small radius. Do not treat a shove as a stun or reset a charge unless future playtesting specifically calls for it.

## Art and handoff
- [Full-bleed 480 × 600 painted card art](portrait.png), [Common-framed proof](framed-proof.png), [art and timing sheet with 72 px proof](effects-review.jpg). The approved frame belongs to the UI; only the portrait should be loaded as the spell picture.
- [Ground cue](fx-ground.png) draws short parallel gold chevrons; [air accent](fx-air.png) forms a broad amber comb with three swept tips. No full circular explosion, persistent fire, or red damage cross.
- [Editable layered SVGs](portrait.svg) for the portrait and both effect sheets ([ground](fx-ground.svg), [air](fx-air.svg)). No font or external asset dependencies.
- Two independent straight-RGBA 4 × 4 sheets, 256 × 256 px per frame, 1024 × 1024 px each. Zero-based row-major frames at 24 fps; 0–5 cue, resolve at frame 6 (0.25 s), strongest frame 7, decay 11–15. Frame 15 clears completely. [Machine-readable timing and scale](effects.json).
- Use the 4.8 tile ground quad under foot shadows and a ~3.2-tile camera-facing accent drawn above it. Source points right; rotate the ground to aim and project the resulting vector into billboard space. Allow at most two layers per cast. Visually profile the footprint on Medium, including when several units overlap the cue.
