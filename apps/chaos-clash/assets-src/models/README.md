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
