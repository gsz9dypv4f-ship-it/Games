# Chaos Clash art specs (for Astra)

This is the exact format the game needs for every art asset. If you follow it, your files can
go straight in without being re-made. The look itself (proportions, palette, lighting, animation
style) is in [style-bible.md](style-bible.md). This file covers **files, sizes and names**.

Astra makes all the art. Code integrates it. If something here can't work for a piece, say so in
its README and we'll adjust the code, not the art.

## 1. Where to deliver

Deliver everything to **`apps/chaos-clash/art-astra/`**, in art-only pull requests (no code,
no files outside this folder). The game never loads from this folder directly. Integration
copies and packs files into `public/` later, all at once.

```
apps/chaos-clash/art-astra/
  README.md                  index of what's delivered + status
  units/<unit-name>/         one folder per troop, building, mythic
  towers/<tower-name>/       main-tower, side-tower (+ per-arena variants)
  props/<prop-name>/         chests, coins, bridges, scenery pieces
  arenas/<arena-id>/         .blend + battle/menu look targets
  cards/                     card pictures (one file per card)
  icons/                     UI icons
  ui/<screen>/               screen mockups and UI pieces (home, battle, shop, ...)
  effects/<effect-name>/     sprite sheets / meshes for effects
  fonts/                     font files + licence
```

Each folder holds:
- the runtime files (`.glb`, `.png`, `.webp`, `.svg`)
- the editable source (`.blend`)
- a short `README.md`: triangle counts, clip list, contact frame, anything unusual
- one review image (turnaround or before/after)

## 2. Names

- **Folders and files:** lowercase kebab-case, made from the game's id.
  For example, `streetBrawler` becomes `street-brawler`, and `cyberYeti` becomes `cyber-yeti`.
- **Runtime models:** `<name>-high.glb` and `<name>-low.glb`.
- **Team mask:** `<name>-team-mask.png`.
- **Shade map:** `<name>-shade.png` (the optional greyscale copy).
- **Card picture:** `cards/<name>.png`.
- **Icon:** `icons/<icon-name>.svg`.

Game ids:

| Group | Ids |
|---|---|
| Troops / buildings / mythics | scrapBot, laserDrone, streetBrawler, alienSwarm, hacker, mechTitan, raptorRider, gooMonster, turret, ratPack, rocketKid, teslaCoil, cyberYeti, octoOverlord, junkGolem, stormWyrm, voidColossus, ravenQueen, mechaShark, graffitiKid, skateGoblins, bubbleCannon, fireflyDrones, pogoBot, sabreTooth, ninjaFrog, boomBox, jetpackChimp, woollyMammoth, thunderRhino, phoenix, mushroomMob, skyHarpoon, mirrorKnight, snowballRoller, lanternGhost, beehive |
| Spells (card picture + effect, no model) | plasmaBomb, freezePulse, portal, meteorStrike, gravityWell, timeWarp, tarPit, healingRain |
| Towers | mainTower, sideTower |
| Arenas | sunny, neon, junkyard, alien, lab |
| Rarities (card frames) | common, rare, epic, legendary, mythic |

If you are unsure whether something is a unit or a spell, check `packages/chaos-core/src/balance.ts`.

## 3. 3D models (units, towers, props)

**Format**
- glTF 2.0 binary (`.glb`), one file per level of detail.
- One mesh and one skin per file.
- Several primitives are fine if each has a clear material name (see team colour below).

**Orientation and scale**
- +Y is up and +Z is the front (glTF default; Blender's −Y-forward export gives this).
- Rest pose is exactly 1.0 tall, feet on y = 0, centred on x = 0, z = 0.
- The game sizes each unit to its collision circle, so never bake in a size.
- Flyers: model them as if standing at y = 0. The game sets the hover height.

**Triangle budgets (high / low)**

| Kind | High | Low |
|---|---:|---:|
| Troop (Brawler, Hacker, Scrap Bot …) | 10,000 | 4,000 |
| Swarm member (each of Alien Swarm, Rat Pack, Skate Goblins …) | 3,000 | 1,200 |
| Mount / medium creature, building (Raptor Rider, Turret …) | 12,000 | 5,000 |
| Giant / Mythic (Mech Titan, Cyber Yeti, Storm Wyrm …) | 16,000 | 6,000 |
| Side tower | 16,000 | 6,000 |
| Main tower | 18,000 | 7,000 |
| Prop (chest, bench, lamp) | 3,000 | 1,000 |

Up to about 5% over is fine for a Mythic. A typical battle has 15–25 units on screen on a phone,
so lower is always welcome.

**Geometry**
- Opaque only: no alpha-blended or alpha-tested cards for hair, fur or leaves.
  Model them as solid shapes, because overdraw is the main cost on iPhone.
- No hidden inner faces, no duplicate shells, no loose floating bits.
- Normals exported. Hard edges only where you want a crisp cartoon edge.
- No vertex colours needed.

## 4. Textures

- **One atlas per level of detail:**
  - 1024 × 1024 for high
  - 512 × 512 for low
  - Main tower may use 2048 for high.
- **RGB:** the painted colour, neutral in team areas (light grey or white). sRGB.
- **Alpha:** baked soft shade (sky light and ambient occlusion), not opacity. 255 = fully lit.
  Keep crevices at 80 or above, so nothing goes muddy.
- **Format:**
  - Embedded WebP (`EXT_texture_webp`) or PNG in the GLB. Both are fine.
  - Integration converts to KTX2 for phones, so don't pre-compress.
- No metal, roughness or normal maps. The game's toon shader adds light and rim.
- **UVs:**
  - 0–1, no overlaps except mirrored parts.
  - At least 4 px of padding around islands at 512.

## 5. Team colour

Two ways are supported. Pick one per model and say which in the README:

1. **Team mask (preferred):** `<name>-team-mask.png`.
   - Same UVs and size as the atlas.
   - Greyscale: white = takes team colour, black = keeps its own colour. Soft edges are fine.
   - Mask only cloth, paint and armour panels. Never mask skin, eyes, teeth or glowing parts.
2. **Team material:** put the team-coloured surfaces on their own primitive, with a material
   whose name starts with `team_tint`.

Other names the game reads:
- A material whose name contains **`emission`** or **`glow`** is drawn as a fixed glow
  (bloom on High) and never team-tinted.
- Everything else is painted as-is.

The game's team colours are blue `#3D8BFF` and red `#FF4D5E`. The renderer applies them, so the
neutral areas in the atlas should be a light, even value (about 70–85% grey) with your painted
shading in them.

## 6. Skeleton and animation

**Skeleton**
- One armature, at most 4 weights per vertex, at most 24 deform bones (the game skins on the GPU).
- A root bone at the origin. The root must not move: walk cycles stay **in place**, and the game
  moves the unit.
- Bone names are free, but keep them readable (`thigh.L`, `forearm.R` …).

**Clips:** 30 fps, names exactly as below (lowercase):

| Clip | Loop | Needed | Notes |
|---|---|---|---|
| `idle` | yes | always | about 2 s breathing loop |
| `walk` | yes | ground units | one full cycle = 2 steps. Put the stride in the README as a fraction of height (e.g. 0.226) so feet don't slide |
| `fly` | yes | flyers (instead of `walk`) | wing or rotor cycle |
| `attack` | no | always | put the **contact frame** in the README (e.g. frame 9). The game times the wind-up so this frame lands on the hit |
| `attack_alt` | no | optional | second attack, alternated with `attack` |
| `hit` | no | always | short flinch, 0.3–0.6 s |
| `death` | no | always | falls and settles. The game sinks the body afterwards |
| `deploy` | no | always | landing after being placed, 0.5–1.2 s |
| `ability` | no | Mythics | the special move. Put its key frame in the README |

**Buildings and towers**
- Buildings and towers use `idle`, `attack` (recoil) and `death` (collapse).
- Towers may add `damaged` meshes (see the towers section below) instead of a death clip.

## 7. Towers

- Same model rules as units.
- Height 1.0, base centred, front (the side that faces the enemy) +Z.
- The turret or head that aims should be its own bone named `aim`. The game rotates it towards
  the target.
- Optional damage stages: extra meshes named `stage-1` and `stage-2` in the same GLB, which the
  game swaps in at 66% and 33% health.
- Main tower and side tower per arena: `towers/<arena-id>/main-tower-high.glb` and so on.
  If there are no arena variants, use one shared pair.

## 8. Arenas

- Deliver a `.blend` built on the real field: the 29 × 52 tile layout from the Sunny Park
  scene, with lanes, river and bridges in the same places.
- Plus a portrait battle render (390 × 844 view, the game camera) and a home-menu diorama render.
- The game bakes the ground and garden from the `.blend` itself. Keep the parts that sit
  under the card tray, or off screen, simple. On a phone the visible ground is about
  x ±23, z −43…33 (game units, field centre at 0).
- Static scenery is merged at build time. Repeated props (trees, lamps, rocks, benches)
  should be **linked duplicates of one object**, so they become instanced. Give each a
  simpler LOD if it's over 1,500 triangles.
- Water, fountains and other moving surfaces: their own named objects, so the game can
  animate them.

## 9. Card pictures

- **Size:** 480 × 600 PNG, transparent background. The game adds the rarity backdrop and frame.
- **Framing:**
  - Character fills about 85% of the height, face visible.
  - Nothing important within 24 px of any edge.
  - Bottom 90 px is partly covered by the level badge.
- **Spells:** a painted scene of the effect, full bleed (no transparency needed), same size.
- **Rarity frames** (UI, not per card): SVG, one per rarity, plus `selected`, `unaffordable`
  and `empty` states. Keep the portrait opening at x 10–70, y 13–69 in an 80 × 94 viewBox,
  as in batch 1.

## 10. Icons and UI pieces

- **Icons:**
  - SVG, 24 × 24 or 48 × 48 viewBox, one icon per file. No embedded bitmaps, no text.
  - Use flat colours from the UI tokens, plus the dark keyline `#182D63`.
  - They must read at 20 px.
- **Panels, buttons, plates and bars:** SVG that can stretch. Either mark the 9-slice insets in
  the README, or keep corners and edges in separate pieces.
- **Text stays live.** No words baked into images (they need translating and resizing). Fonts
  go in `fonts/` with their licence (OFL or similar). Fredoka is already approved.
- **Tap targets:** at least 44 × 44 px at iPhone size.
- **No blur or glow filters** that need a second render pass. Fake soft glows with gradients.
- **UI colour tokens** (from batch 1):
  - sky `#3694E8` / `#2369C7`
  - face `#64B9FF` / `#367BD8`, highlight `#B9EBFF`
  - keyline `#182D63`, cream `#FFF4D7`
  - brass `#FFE16F` / `#F5A631` / `#A7632B`
  - mint `#85F2AD`
  - team `#3D8BFF` / `#FF4D5E`
  - elixir `#F695FF` → `#B626DA`
- **Mockups:**
  - PNG at 390 × 844 (iPhone) and 1366 × 768 (Chromebook).
  - Plus the SVG source with each component as a named group.

## 11. Effects

- **Sprite sheets:**
  - PNG, square frames of 128 or 256 px, in a grid.
  - Frame count and fps in the README. Premultiplied-friendly: black background or
    transparent, with no halo.
- **Mesh effects** (shockwaves, beams): GLB under 1,000 triangles with a greyscale texture.
  The game colours and animates it.
- **Keep overdraw small:** few big transparent quads on screen at once.

## 12. Checklist before opening a PR

- [ ] Files are only under `apps/chaos-clash/art-astra/`, with kebab-case names
- [ ] Each GLB is 1.0 tall, +Z front, feet at 0, has high and low files, and is within budget
- [ ] Each atlas is the right size, with RGB colour and alpha shade, and is opaque
- [ ] Team mask or `team_tint` material is included, with glow materials named
- [ ] Clips are named exactly, at 30 fps, in place, with the stride and contact frame in the README
- [ ] Card pictures are 480 × 600 and transparent
- [ ] Icons are SVG with no text
- [ ] README and a review image are included
