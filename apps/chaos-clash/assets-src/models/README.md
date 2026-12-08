# Chaos Clash 3D models (Tripo AI, made from apps/chaos-clash/concept)

Source models for the 9 original units and 2 towers. ~38k triangles each, one baked colour texture (2048px JPEG), PBR material. NOT rigged (no skeleton/animations yet). Facing direction and scale vary per file — normalise in code.

| File | Card |
|---|---|
| scrap-bot.glb | Scrap Bot |
| laser-drone.glb | Laser Drone |
| street-brawler.glb | Street Brawler |
| alien-swarm.glb | Alien Swarm (one alien) |
| hacker.glb | Hacker |
| mech-titan.glb | Mech Titan |
| raptor-rider.glb | Raptor Rider |
| goo-monster.glb | Goo Monster |
| turret.glb | Turret |
| side-tower.glb | Side Tower |
| main-tower.glb | Main Tower |
| storm-wyrm.glb | Storm Wyrm (Mythic, flying dragon) — ~38.6k tris, base colour + normal/roughness maps, not rigged. Preview: _storm-wyrm-preview.jpg |

## Update C cards: drop-in file names

Put a Tripo (or any) GLB here with exactly this name and run `npm run models`; the game uses it instead of the code-built model (team tint, lighting, LODs and the rig are added automatically). Until then the code-built model is shown.

| File | Card | Rig |
|---|---|---|
| sabre-tooth.glb | Sabre-tooth | four legs (raptor rig: legs, head, tail) |
| ninja-frog.glb | Ninja Frog | humanoid |
| boom-box.glb | Boom Box (building) | none (it thumps in code) |
| jetpack-chimp.glb | Jetpack Chimp (flyer) | humanoid |
| woolly-mammoth.glb | Woolly Mammoth | four legs |
| thunder-rhino.glb | Thunder Rhino | four legs |
| phoenix.glb | Phoenix (Mythic flyer) | wings (wyrm rig) |

(Time Warp is a spell: no model.)

## Tripo wish-list (most to gain first)

These cards still use code-built models only. In a busy battle they look plainest next to the scanned ones:

| Priority | File | Card | Why |
|---|---|---|---|
| 1 | phoenix.glb | Phoenix | Mythic: should look as special as the Storm Wyrm |
| 2 | woolly-mammoth.glb | Woolly Mammoth | huge on screen, fur is hard to build from shapes |
| 3 | thunder-rhino.glb | Thunder Rhino | Legendary; armour plates would read much better scanned |
| 4 | sabre-tooth.glb | Sabre-tooth | four-legged animal, the walk sells it |
| 5 | octo-overlord.glb | Octo Overlord | Legendary with no scan yet |
| 6 | cyber-yeti.glb | Cyber Yeti | big Epic, flat look next to the scanned Titan |
| 7 | jetpack-chimp.glb | Jetpack Chimp | |
| 8 | ninja-frog.glb | Ninja Frog | |

(Octo Overlord and Cyber Yeti need one line each in `scripts/build-models.mjs` too, like the Update C ones.)

`_preview-sheet.jpg` is a quick software render (front + angled view) of each file.

## In the game

These sources are never changed. `npm run models` (scripts/build-models.mjs) turns them into the optimised files in `apps/chaos-clash/public/models/`:

1. **Normalise:** face +Z, feet at the origin, height 1.
2. **Simplify** to a triangle budget, with two levels of detail:
   - troops: 10k high / 4k low;
   - Titan and towers: 16–19k high / 6–7k low;
   - one Swarm alien: 3k high / 1.2k low.
3. **Auto-rig:**
   - humanoids get leg, arm and head bones from measured joints;
   - the raptor gets legs, head and tail;
   - the drone gets four spinning rotors;
   - the turret and towers get a head that turns to aim;
   - skin weights are by proximity.
4. **Textures:** WebP at 1024 px (high) and 512 px (low).
5. **Compression:** meshopt.

Re-run it after changing a source file or a budget/skeleton in the script.

| raven-queen.glb | Raven Queen (Legendary, upcoming card) — ~38k tris, not rigged |
| void-colossus.glb | Void Colossus (Mythic, upcoming card) — ~38k tris, not rigged |

Preview of the two upcoming cards: _raven-queen-void-colossus-preview.jpg

### Titan model swap
`titan.glb` here is the private source intake, not a file the browser downloads.
The art prototype uses an adapted CC0 Blender Studio head and original
armour with the existing rig, credited in Settings. The code-built Titan remains the fallback when
scanned models are disabled or the asset is unavailable. No raw private source
asset belongs in Git or in the public build.

To swap: author two LODs from the source with their feet at y=0, normalized
height 1, and forward +Z. Use one skinned draw, team armour mask, and the
standard `idle`, `walk`, `attack`, `hit`, `death`, `deploy` clips plus
`ability` (the 1.5s raising/charge motion), `snap_release` (finger flick and
recovery). The thumb and middle finger must have independent joints. Put the
`FX_Snap` empty directly under the gauntlet joint, at the point where the snap
occurs. Preserve this empty when optimizing. Keep under 16k/6k triangles and
1024/512 texture sizes (high/low). Use the existing external-model packer and a
lazy `titan` entry in `public/models/manifest.json`, committing only the
optimized `titan.high.glb`, `titan.low.glb`, their manifest entry, and
replacement framed + transparent portraits. Both models share their rig so
the low LOD can safely serve as the outline. Card data and online rules stay
unchanged when replacing the model.
