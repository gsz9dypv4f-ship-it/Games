# Chaos Clash • Arena look targets

Sunny Park is the approved visual benchmark. The other arenas share its chunky, readable shapes and lighting hierarchy, not its palette. These are Blender art references, not runtime assets or code changes. Each `.blend` is self-contained: the original Tripo model textures are packed, both battle cameras are saved, and the portrait camera is active on open. To rerender the landscape, set the scene camera to **02 | Battle Camera • Landscape 16:9** and the output to **1280 × 720**.

| Arena | Phone portrait (9:19.5) | Landscape (16:9) | Blender scene | Before / after |
|---|---|---|---|---|
| Sunny Park | [PNG](01-sunny-park-portrait.png) | [PNG](01-sunny-park-landscape.png) | [Blend](01-sunny-park.blend) | [Compare](comparisons/01-sunny-park-before-after.jpg) |
| Neon Rooftop | [PNG](02-neon-rooftop-portrait.png) | [PNG](02-neon-rooftop-landscape.png) | [Blend](02-neon-rooftop.blend) | [Compare](comparisons/02-neon-rooftop-before-after.jpg) |
| Junkyard | [PNG](03-junkyard-portrait.png) | [PNG](03-junkyard-landscape.png) | [Blend](03-junkyard.blend) | [Compare](comparisons/03-junkyard-before-after.jpg) |
| Alien World | [PNG](04-alien-world-portrait.png) | [PNG](04-alien-world-landscape.png) | [Blend](04-alien-world.blend) | [Compare](comparisons/04-alien-world-before-after.jpg) |
| Lab | [PNG](05-lab-portrait.png) | [PNG](05-lab-landscape.png) | [Blend](05-lab.blend) | [Compare](comparisons/05-lab-before-after.jpg) |

Each comparison uses the prior version on the left and the current target on the right. Sunny Park compares against the approved draft, Lab against the first art pass, and Neon Rooftop, Junkyard and Alien World against the previous full-set review.

## Framing and readability

The source baseline is `1314158`: `packages/chaos-core/src/arena.ts`, `src/render/{view,coords,sunny,arenaThemes,scans}.ts` under the game, and the concept sheets and original GLBs. The current playing field is **29 × 52** units, rather than the earlier approximate 21 × 38. The river, lane and tower centres follow the source, with the red main tower at the far end and both blue princess towers in front of the blue main. Blender uses **(x, −z, y)** for the game's Three.js coordinates.

Both cameras use the source's 50° down-angle, responsive perspective fit and 22° phone / 20° landscape vertical field of view. The upper inset is 0.6%; the phone uses an 18% example card-tray inset (the game measures the real tray per device). The 16:9 art frame uses a 7% lower inset and shows more of the set than the live browser canvas, which is width-capped. No HUD is baked into the artwork. The original Tripo troop meshes and textures are preserved. Troops are scaled up roughly 46–65% from the first art pass and shaded with a selective rim. Six high-contrast team rings use a dark keyline, a blue or red band and small pale accents. Their positions are presentation-only; tower, bridge, lane and camera transforms match the first art pass. The six towers, two crossing points and one contained burst are readable before smaller scenery. The river is a single posed frame of flowing materials and foam, not a video or simulation.

## Palette and lighting

- **Sunny Park:** warm directional sunshine, calmer leaf greens, ochre pavers and blue water. Keep the lawn slightly desaturated with broad variation and sparing tufts so the troops read first. Fountains, trees and a terracotta gate frame the board.
- **Neon Rooftop:** ink-blue rooftop with magenta signage, electric cyan practicals and violet paving. City windows frame the far edge; stairs and lit kiosks fill the near edge. A soft, cool fill hits just the troops, keeping them out of the purple shadows without changing the rooftop lighting.
- **Junkyard:** grey concrete lanes against warm, muted brown dirt and dark teal oil-streaked water. A crane, stacked scrap, loader and rail apron frame its scrapyard silhouette.
- **Alien World:** cool, muted basalt on the playfield, chalky lilac lanes and an unmistakable chartreuse river. Teal plants, coral rock shelves and mineral pools frame the field.
- **Lab:** petrol teal and brushed silver, cyan coolant and yellow hazard markings. A reactor and airlock frame the far end; equipment and a hologram frame the foreground.

## Translating the look to iPhone and Chromebook

Bake the static key, fill and ambient occlusion into the arena material/vertex colours or one modest lightmap; use blob/contact shadows under moving troops. Start with one 1024–2048 square atlas for a theme's base colours, a small shared trim/packed mask atlas, and mipmaps/KTX2 where supported. Keep the game's existing **1024/512 px** character texture tiers and meshopt/LOD pipeline rather than shipping the packed Blender sources. Use instanced trim, foliage and pavers; merge the buildings or distant rocks into a few silhouette groups. Use a flat alpha decal with a dark keyline for team rings, an opaque river plane with two scrolling ripple layers and small foam strips, emissive masks or transparent halos instead of area lights, and a billboard burst rather than volumetrics or full-screen bloom on Low. This keeps the important colours and silhouettes without trying to reproduce offline Cycles lighting live. Profile on actual low-tier devices before increasing texture or draw-call budgets.
