# Patchwright · Epic troop · 4 elixir

A saffron enamel field tailor with a fixed mint visor, a coral hand loom and an oversized thread spool. The chest, helmet side wings, shoulder shields and backpack take team paint; quilt, eyes, stitch insignia and warm loom stay their own colors. Patchwright is a mid-range ground support, not a replacement for either a frontline fighter or Healing Rain.

[Design sheet](patchwright-design-sheet.jpg) · [Neutral and team turnarounds](patchwright-turnaround.jpg) · [72 px card proof](patchwright-72px.png)

## Proposed balance, level one

| Parameter | Proposal |
|---|---|
| Rarity and cost | Epic, 4 elixir |
| Hit points | 820 |
| Normal attack | 80 damage, 1.4 s interval, 3.2 range; ground only |
| Sight / collision | 5.8 / 0.53 |
| Move speed | 0.90 |
| Role | Mid-line ground troop; extend one push or reinforce a defender |
| Field Patch | Every 7 s, give one eligible allied troop in line of sight within 3.6 tiles a 175-point temporary hit buffer for 3 s |

Field Patch cannot target self, towers or buildings. Eligible targets include air and ground allied troops; pick the closest ally to an enemy, then nearest to Patchwright, then a stable unit-ID tie-breaker. Never stacks or increases permanent HP; spend temporary HP on incoming damage first, then normal HP. A buffed target does not consume another cast; choose the next eligible target instead. Skip the cast if nobody qualifies. These rules are first-playtest proposals, not final gameplay.

**Good with:** Street Brawler pushing into Rocket Kid poke; 175 absorbs one full 92-damage hit and nearly all of a second at level one if both occur in the window. More expensive than simply playing a cheap blocker; only supports one target.

**Good into:** spaced Rocket Kid and other single-target pressure, especially when the ally first enters enemy range. Not a direct counter to backline or air swarms; its own normal attack cannot hit air.

**Counterplay:** Sewer Rats and Alien Swarm erase the small buffer quickly, and Hacker can poke from 5.0 range before Patchwright reaches 3.2. Plasma Bomb punishes the natural temptation to cluster; the buffer protects only its selected ally and Patchwright cannot self-buffer.

## Art and export

| LOD | Triangles | Deform bones | Opaque geometry | Packed painted atlas |
|---|---:|---:|---|---|
| patchwright-high.glb | 9,042 | 18 | 1 mesh, 1 skin, 3 material primitives | 1024×1024 |
| patchwright-low.glb | 3,970 | 18 | 1 mesh, 1 skin, 3 material primitives | 512×512 |

- patchwright.blend is editable, with both meshes (Low hidden for studio review), the rig, NLA actions, light rig, and packed textures. GLBs use game-space +Y up and +Z front; rest pose is 1.0 high and soles on y≈0. Root stays fixed. Palette-atlas swatches are intentionally reused across like-painted pieces.
- The material named “team_tint | half-shell panels” is the dynamic team primitive. One optional greyscale team mask per LOD matches its paint UVs. The only emission material is mint detail; preserve its color. The alpha channel in patchwright-shade*.png carries directional paint shading, not geometry transparency.
- patchwright-portrait.png is the clean transparent 480×600 Blender hero portrait. patchwright-framed-portrait.png is a review composition with the approved Epic overlay, not an alternate runtime portrait.

### 30 fps action timing

| Clip | Blender frames | Notes |
|---|---|---|
| idle | 1–61 | Breathing, spool ticks; loop |
| walk | 1–25 | Two steps in place; approx. 0.29 character heights per cycle as first speed-match setting |
| attack | 1–38 | Loom winds back and snaps forward; contact f15 (frame index 14 / 467 ms after clip start) |
| hit | 1–16 | Short backswing with helmet recoil |
| death | 1–49 | Rolls back and settles; cosmetic pose movement only |
| deploy | 1–32 | Short fall, compression and stand-up |

### Field Patch visual

patch-buffer-contact-4x3.png is a separate 512×384 straight-alpha sprite sheet, 12 cells of 128×128 pixels, row-major, 30 fps, no runtime hookup. Use on the **recipient**, not the caster. Frame index 5 is the largest flash; hold frame index 11 or show patch-buffer.svg for remaining duration. Expire promptly when spent, with a brief shrink/fade. Keep the mint stitched X outward-facing and compact so it never reads as an AoE or a heal. For a staging proof, trigger the label with attack contact at frame 15.

No balance, UI, gameplay or runtime integration is included.
