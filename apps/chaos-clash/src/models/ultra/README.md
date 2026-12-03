# Ultra troop models: style guide

Every troop, building and Mythic is rebuilt here to one standard. `brawler.ts` is the reference model.

## What the player sees
- The battle camera looks down at about 50 degrees from far away, so each troop is only about 60-90 px tall on an iPhone.
  Your own (blue) troops walk away from the camera, so the player mostly sees their **back and top**. Red troops face the camera.
- What reads at that size: the silhouette, 2-3 big colour blocks, the team colour, glowing bits and a big head or face.
- The close-up (card info, card art) shows the detail: faces, plates, rivets, belts and gear.

## Rules
1. **Proportions:** chunky and appealing. Humanoids are about 2.5-3 heads tall, with big hands, big feet and a wide stance.
   Creatures get oversized heads, paws and claws. Exaggerate the one feature that defines each troop (the Mammoth's tusks, the Yeti's fists).
2. **Team colour on large areas,** visible from behind and above: back, shoulders, helmet or hood, backpack, saddle, cape, sneakers, roof.
   Use `'team'` (saturated), `'teamD'` (dark trim) and `'teamL'` (light trim). `'glow'` is a team-coloured light.
   Aim for at least 25% of the visible surface from the battle camera. Creatures wear team gear: a saddle, collar, armour, war paint, a banner or bandana.
3. **Shapes:** no plain spheres or boxes for major masses.
   - Use `k.sculpt()` for organic masses: V-tapered torsos, pear heads, bellies, snouts.
   - Use `k.chunk` / `k.plate` (bevels and rivets) for armour.
   - Use `k.tufts` for hair, fur, feathers and spikes.
   - Use `k.fist` and `k.boot`.
4. **Faces:** characters with faces get `k.eyes()` (big whites, iris, pupil, glint, brows with an attitude) and `k.mouth()`.
   Place the eyes ON the head surface: their z must reach the front of the head.
5. **Colour:** 3-4 main colours per troop plus the team colour, saturated and warm. Use the `U` palette in `common.ts` or your own.
   Avoid grey-on-grey. Metal is cool steel with warm accents. The shading is baked automatically (gradient, AO, worn edges).
6. **Detail:** belts, buckles, straps, plates with rivets, pouches, weapon detail, stitches.
   Wrap tiny things in `k.detailOnly()` so the Low tier stays light.
7. **Budget:** under 12000 triangles on `high` (alien swarm 8500, Storm Wyrm 15000) and under 6000 on `low` (`models.test.ts`).
8. **Animation** (pure functions of `AnimState`, see `common.ts`):
   - an idle breathing bounce and a little look-around (head part);
   - a weighty stride (`walk()`);
   - an attack with anticipation (`strike()`: wind-up, snap, hold, recover) and the body behind it (`punchBody()`);
   - buildings: an idle mechanism (spin, pulse, bob) plus attack recoil.
   - The renderer adds the hit flinch, deploy drop and death topple for every unit.
   - Every part an animation writes to must exist. Walking must change the pose (except buildings).
9. **Keep the contract:** the same `UnitModelKind` key and roughly the same footprint (the gameplay collision size is not changed).
   - Keep the gait leg length in line with the model's hip height (no foot sliding).
   - Keep `hover` for flyers and the same `death` style.
   - Part names are free, but the scanned-model pose code reads `legL`, `legR`, `armL`, `armR`, `head`, `body`, `tail` and `rotor0`-`rotor3` if they exist.
