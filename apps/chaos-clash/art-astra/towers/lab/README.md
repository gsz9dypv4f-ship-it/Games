# Lab towers | Pearl Enamel / Coolant Crown

A matching pair of coolant-control structures for Chaos Clash's Lab: light ivory/pearl ceramic, brushed petroleum-teal seams, broad cobalt or warm coral panels, optical turquoise and acid-lime coolants. The King has a wide pressure housing, heavy angled buttresses, coolant pipes and a large, pronged jewel crown. The smaller Princess reads as a compact forward chevron with a three-point crest and a single glazed face. Their silhouettes, not the lights alone, differentiate class. Colors echo the approved Lab arena fixtures without darkening the playing surface.

## Deliverables and placement

The packed `lab-towers.blend` contains all states and LODs in labelled collections. Toggle the hidden base/head objects to inspect another state; the files below are the portable art versions. Assets are glTF +Y-up and +Z-forward (Blender Z-up and −Y-forward), with a centered, unchanging contact origin. All states use the intact height reference scale. The optional separate `head` component holds the visual cap/crest relative to a fixed pivot; rubble only has a `base`. No gameplay hooks are shipped.

- King: high/low intact measures **7,216/4,224 triangles**. No state exceeds **7,512/4,434**, under the **18k/7k** cap. Native display height **6.0047** world units. Position centered on **(0, ±21.25)** in the arena.
- Princess: high/low intact measures **3,884/2,228 triangles**. No state exceeds **3,986/2,300**, under the **16k/6k** cap. Native display height **3.9956** world units. Positions **(±8.7, ±15.8)**.
- Model stems are `lab-{king,princess}-{intact,chipped,major,rubble}-{high,low}.glb`. Do not independently stretch a broken state to fill height 1; it intentionally loses pieces. Follow the runtime's tower orientation, footprint/collision radius, ring anchors and world height.

| State | Physical read |
|---|---|
| Intact | Bright coolant and complete color plates/crown. |
| Chipped | Narrow branching exposed ceramic breaks, heat marks, a shorter damaged tine; footprint stays fixed. |
| Major | Multiple crown/head sections removed or lowered, bent/missing armor and hoses, visibly dimmer coolant; collapse is approaching. |
| Rubble | Foundation and low fragmented heap only, with surviving scraps and cold frosted cell, no upright tower or emission. |

Every GLB embeds one opaque atlas (1,024² high / 512² low), with baked shade in alpha; alpha is not surface transparency. Materials share the atlas. Binary RGB masks and proof textures tint only broad painted metal/ceramic armor and rim accents. The glass, ivory edges and scorch marks keep their inherent colors. Opaque modeled strips and baked highlights are readable without post-processing. Optional limited bloom can enhance sealed coolant in high mode; no dynamic lights or separate material maps are required on phones.

The damage and team sheets use a studio, while the battle close-up reuses the real 22° battle camera transform, native tower anchors and scale, and the shipped generic Tripo as the baseline, under one common optical crop per role (both faction paints shown at the same near-side anchor). The neutral studio comparison is not a running deployment. These are replacement art files only.
