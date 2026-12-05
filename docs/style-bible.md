# Chaos Clash style bible

The look every model, arena, effect and card follows. Our own style: chunky, readable,
toy-like 3D with a hand-painted feel. Clear at phone size first, detailed up close second.
No other game's characters, names or art.

## 1. Read at 40 px

A troop is about 40-70 px tall on an iPhone in battle. Everything is judged at that size first.

- **Silhouette first.** Each unit must be recognisable as a black shape: one big signature
  feature (the Brawler's fists, the Scrap Bot's dome eye and wrench claw, the Hacker's hood
  and glowing keyboard).
- **Big shapes, few of them.** Three sizes of form (large body, medium limbs and gear,
  small trim); no noisy surface detail that turns into grain on screen.
- **Strong value contrast** between the head/face, the body and the ground. Faces and eyes
  are the brightest or most saturated spot.

## 2. Proportions

| Kind | Head (share of height) | Notes |
| --- | --- | --- |
| Humanoid troops | 0.20-0.25 | big hands/fists (~1.5x real), short legs, wide stance |
| Chibi bots / small units | 0.35-0.45 | huge head or dome, stubby limbs |
| Giants / Titans / Mythics | 0.12-0.16 | heroic: broad shoulders, small head, massive forearms |
| Creatures / mounts | n/a | oversized head and feet; body reads as one mass |
| Towers | n/a | wide base, tapering, a clear "head" that aims |

## 3. Detail budget (triangles, high / low LOD)

| Kind | High | Low |
| --- | --- | --- |
| Troop | 10 000 | 4 000 |
| Mount / medium | 12 000 | 5 000 |
| Giant / Mythic / side tower | 16 000 | 6 000 |
| Main tower | 18 000 | 7 000 |
| Swarm member | 3 000 | 1 200 |

Low LOD is used on Low quality and for distant/small views. Bevels are faked in the
texture, not modelled.

## 4. Materials

- One colour texture per model (painted, already lit softly) plus a baked **shade** map
  (soft sky light + ambient occlusion) stored in the texture's alpha. No metal/roughness
  maps: the toon shader does the rest.
- Materials are told apart by colour and painted highlights only: metal = cool grey with
  a bright edge stripe, cloth = warm mid tones, skin = warm and saturated, glow parts =
  near-white core with saturated rim (they get bloom on High).
- Crevices go no darker than ~45% (the baked shade is mapped to 0.32-1): models must never
  go muddy on a dark arena.

## 5. Palette

- Saturated but not neon, except glow parts and effects.
- Each unit keeps **one dominant hue** plus one accent (Brawler: warm skin + white hoodie;
  Scrap Bot: rust orange + steel; Hacker: charcoal + cyan glow).
- Arenas use mid-value, lower-saturation grounds so units always pop above them.

## 6. Team colour

- Team colour goes on **cloth and painted panels only** (hood, jacket, armour plates,
  banners), never on skin, eyes or glow parts.
- Blue team: `#3d8bff` family; red team: `#ff4d5e` family. The game tints those areas
  through the team mask, so the source texture keeps its own colours and the mask
  regions are neutral light tones.
- Ground ring under each unit carries the team colour too (already in game).

## 7. Lighting

- Key light from the camera's upper left, warm (sun); cool sky fill; dark bounce from below.
- Baked into the shade map in Blender: sky-gradient dome + soft sun (Cycles), then the
  game adds its own sun, hemisphere light and rim.
- Card pictures: warm key front-right, cool fill left, two white rim lights behind,
  low 3/4 angle (heroic), the face always visible.

## 8. Outline and rim

- Every unit and tower gets the dark inverted-hull outline (thickness scaled with the
  model's screen size), so it separates from any arena.
- A thin bright rim light on the top/back edges (stronger on High).
- Effects and glow parts get no outline.

## 9. Animation

- 30 fps clips, keyed poses with eased (auto-clamped Bezier) curves.
- Every action has **anticipation** (wind-up, opposite direction), a fast **action**, and
  **follow-through** (overshoot, settle). Impact frames are held for a beat.
- Clip set per unit: idle (breathing loop), walk/fly (locked to ground speed: no sliding),
  attack (wind-up timed so the impact frame lands on the hit), alternate attack where it
  fits, hit-react, death (falls and settles; the game sinks it), deploy landing.
- Style sets (`tools/blender/anim.py`): **brawler** (melee punches), **caster** (ranged: gather,
  push), **blob** (squash and stretch), **crawler** (six legs, tripod gait), **hover** (bob and
  tilt, rotors wobble), **runner** (two-legged mount with rider), **queen** (flapping wings,
  staff). More to come (dragon, building).
- Clips crossfade over 0.14 s in game.

## 10. Card pictures

- Rendered in Blender at 480x600, transparent, composited on the rarity backdrop in game.
- Hero pose (usually the attack wind-up), face visible, character fills ~85% of the height,
  nothing important cut by the frame.
- Spells: a painted scene showing the effect in action (no character needed).
