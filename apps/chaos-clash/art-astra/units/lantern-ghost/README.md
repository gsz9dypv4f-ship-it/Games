# Lantern Ghost | Rare flyer · Goldlight encore

The shipped procedural character is the reference: a playful sheet ghost in a crooked cap with an expressive little mouth and a lantern held out to the side. This pass restores the original's bouncy, scalloped silhouette and pushes the details that survive at phone size. Six sculpted hem lobes and a curled sheet-tail do the work of many little details. Large luminous eyes, pink cheeks, a curved cap with a chunky crescent pin and a broad mantle carry the personality. The pearly mint sheet and gold sparkle stay distinct from the high-saturation cobalt or raspberry team panels.

The large brass lantern has a luminous amber-gold casing, a skylight, four shadowed frame rails and three oversized floating spark facets. These are opaque mesh accents that read without bloom, including from the battle camera. Only the cap, its main brim and the broad outer cape switch team tints. Inherent light, face, piping, pin and accents remain the same.

| Asset | Geometry | Texture / skin |
|---|---:|---|
| `lantern-ghost.high.glb` | 9,712 triangles | One embedded 1024² atlas, one 10-joint skin |
| `lantern-ghost.low.glb` | 3,899 triangles | One embedded 512² atlas, one 10-joint skin |
| `lantern-ghost.blend` | Both LODs and all proof/neutral maps packed | Z-up authoring, forward −Y |

Portable GLBs face +Z, are Y-up and use a grounded origin with a rest height of 1. Native preview height is **2.0231** world units and hover is **+1.56**. Keep the game-owned footprint, ring and hover. Six 30 fps actions are `idle`, `walk` (airborne drift), `attack` (lantern swing), `hit`, `death` (collapse suitable for the existing poof) and `deploy`. These are illustrations of motion, not gameplay logic. The body/head, hat, two-piece wisp, cape, sleeve mitts and lantern are articulated independently where needed.

Neutral base RGB and positive shade in alpha are packed into one opaque atlas at each LOD, and the binary RGB team map selects paint only. The fixed-gold emitter and a low-intensity pearl fill use the same atlas. No transparent fabric, separate lightmap, GPU particles or per-unit lamp is required. A little bloom is optional on high quality. Use the low LOD in crowded phone scenes.

- `lantern-ghost-phone-read-before-after.jpg`: shipped, previous PR look and this revision from the same real Sunny Park renderer at the 390 CSS px viewport, showing both teams together.
- `lantern-ghost-battle-closeup-before-after.jpg`: exact optical enlargement from that game camera; no angle, roster position or scale substituted.
- `lantern-ghost-before-after.jpg`: separate matched neutral-studio optical close-ups at the native perspective, size and hover for both teams.
- `lantern-ghost-team-proofs.jpg` and `lantern-ghost-turnaround.jpg`: authored form and team readability in a studio.

No game code or runtime logic is included.
