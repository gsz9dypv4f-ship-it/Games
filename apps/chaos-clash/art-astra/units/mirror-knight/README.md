# Mirror Knight — Legendary opal champion

Art-only target for the existing Legendary Mirror Knight. Retains the swept team plume, expressive slit helm, floor-length team cape and tabard, original shield/sword silhouettes, and a deliberate overhead swing. The design uses pearlescent opal plates with fixed paint strokes, soft champagne edges and two dark-eyed openings with fixed mint light. A chunky kite shield has a faceted reflective impression, not a live screen-space mirror.

The current card reflects **one third of damage taken from troops and buildings**; it is not limited to projectiles. The optional shield-brace action is only a visual asset and neither changes that effect nor adds invulnerability. Current Chaos upgrades and rules remain untouched.

| Deliverable | Budget / art |
|---|---|
| `mirror-knight.blend` | Source with both mesh tiers, packed painted textures, review cameras, 22-joint rig and editable actions |
| `mirror-knight-high.glb` | 9,841 triangles, embedded 1024² atlas |
| `mirror-knight-low.glb` | 3,899 triangles, embedded 512² atlas |
| `mirror-knight-albedo.png` | Neutral, UV-aligned painted color atlas |
| `mirror-knight-shade.png`, `-shade-low.png` | Light/shade in alpha alongside matching RGB, 1024² / 512² |
| `mirror-knight-team-mask.png` | 1024² binary team paint mask (non-color) |
| `mirror-knight-team-blue-proof.png`, `-team-red-proof.png` | UV-identical inspection variants, not additional runtime downloads |

**Team channels.** Neutral `team_tint` is on the breast tabard, top-facing pauldron domes and inlays, swept plume, cape, shield rim and back. The shield face, visor, sword's reflection accents and gilded edges are fixed. Keep reflection on an independent mint glow/material channel to avoid tinting it red/blue or washing out the foreground on night maps. Main color is hand-painted; no live blur, mirror probe, secondary rough/metal atlas or particle cache is required.

**Orientation.** Blender +Z up, −Y forward. glTF +Y up, +Z forward; rest height 1 normalized unit and foot soles on zero. There is no baked size or ground ring from the old battle rig. For the matched comparison the original raw geometry uses its existing 1.181802× display scale, and the normalized new mesh uses the measured 3.55527-unit actual height. Both remain grounded, regardless of the game's nominal health-label height.

**Animation (30 fps).** `idle` 49 frames, `walk` 33, `attack` 33 (wind-up 10, contact pose 16, follow-through 20), `hit` 19, `death` 46, `deploy` 27, `reflect` 31 (optional shield-brace cue). No baked root travel for locomotion, no authored combat timing assumptions. Sword and shield have independent pivots; cape tip and plume lag torso motion. The game owns stuns, actual hit timing, reflect amount, health marks and spawned effects.

**Review.** Studio and portrait-battle before/after sheets compare exact native geometry to the new art in a matched crop and neutral lighting. `mirror-knight-team-and-views.jpg` has the same Blue and Red pose plus raised and back views. The portrait battle image is a fixed optical crop of the real art camera, not a live gameplay test.

**Optional reflect flash artwork.** `mirror-knight-reflect-sheen.svg` and its 256² transparent PNG are the same reusable, unanimated artwork. Anchor the broad mint/lilac stroke at the visible shield face, then let the existing animation/event own any placement and duration. An illustrative quick cue could use the original camera's view size with one flash and fade; keep it separate from team tint and avoid full-screen or looping brightness. `mirror-knight-reflect-proof.jpg` previews the separate layer in a close-up, not in the simulated game.
