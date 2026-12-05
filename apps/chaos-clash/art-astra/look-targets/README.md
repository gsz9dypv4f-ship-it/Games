# Chaos Clash • Arena look targets

These are Blender lighting and art references, not game assets or code changes. Each `.blend` is self-contained: the original Tripo model textures are packed, both battle cameras are saved, and the portrait camera is active on open. To rerender the landscape, set the scene camera to **02 | Battle Camera • Landscape 16:9** and the output to **1280 × 720**.

| Arena | Phone portrait (9:19.5) | Landscape (16:9) | Blender scene |
|---|---|---|---|
| Sunny Park | [PNG](01-sunny-park-portrait.png) | [PNG](01-sunny-park-landscape.png) | [Blend](01-sunny-park.blend) |
| Neon Rooftop | [PNG](02-neon-rooftop-portrait.png) | [PNG](02-neon-rooftop-landscape.png) | [Blend](02-neon-rooftop.blend) |
| Junkyard | [PNG](03-junkyard-portrait.png) | [PNG](03-junkyard-landscape.png) | [Blend](03-junkyard.blend) |
| Alien World | [PNG](04-alien-world-portrait.png) | [PNG](04-alien-world-landscape.png) | [Blend](04-alien-world.blend) |
| Lab | [PNG](05-lab-portrait.png) | [PNG](05-lab-landscape.png) | [Blend](05-lab.blend) |

## Framing and readability

The source baseline is `1314158`: `packages/chaos-core/src/arena.ts`, `src/render/{view,coords,sunny,arenaThemes,scans}.ts` under the game, and the concept sheets and original GLBs. The current playing field is **29 × 52** units, rather than the earlier approximate 21 × 38. The river, lane and tower centres follow the source, with the red main tower at the far end and both blue princess towers in front of the blue main. Blender uses **(x, −z, y)** for the game's Three.js coordinates.

Both cameras use the source's 50° down-angle, responsive perspective fit and 22° phone / 20° landscape vertical field of view. The upper inset is 0.6%; the phone uses an 18% example card-tray inset (the game measures the real tray per device). The 16:9 art frame uses a 7% lower inset and shows more of the set than the live browser canvas, which is width-capped. No HUD is baked into the artwork. The original Tripo troop meshes and materials are used with uniform scaling. Team discs, plinths and a selective tower accent tint keep silhouettes readable at phone scale; source textures and meshes are not edited. The six towers, two crossing points and one contained burst are readable before smaller scenery. The river is a single posed frame of flowing materials and foam, not a video or simulation.

## Palette and lighting

- **Sunny Park:** warm daylight, leaf greens, ochre wear, cool blue water. Pale promenade stone and fountains make the grass look like a maintained park.
- **Neon Rooftop:** layered lavender/ink city blocks, cyan practicals and magenta edge light. The play surface is quieter than the skyline and signs.
- **Junkyard:** warm rust, dusty ochre and oxidised water. Cranes, stacked scrap and dark oil spills give the margins a strong industrial silhouette.
- **Alien World:** violet regolith, mint and pink plant shapes, lime mineral pools. Bright clusters stay mostly outside the lanes.
- **Lab:** cool slate and silver, cyan coolant and yellow safety accents. The airlock and reactor bays frame the fight without competing with it.

## Translating the look to iPhone and Chromebook

Bake the static key, fill and ambient occlusion into the arena material/vertex colours or one modest lightmap; use blob/contact shadows under moving troops. Start with one 1024–2048 square atlas for a theme's base colours, a small shared trim/packed mask atlas, and mipmaps/KTX2 where supported. Keep the game's existing **1024/512 px** character texture tiers and meshopt/LOD pipeline rather than shipping the packed Blender sources. Use instanced trim, foliage and pavers; merge the buildings or distant rocks into a few silhouette groups. Use an opaque river plane with two scrolling ripple layers and small foam strips, emissive masks or transparent halos instead of area lights, and a billboard burst rather than volumetrics or full-screen bloom on Low. This keeps the important colours and silhouettes without trying to reproduce offline Cycles lighting live. Profile on actual low-tier devices before increasing texture or draw-call budgets.
