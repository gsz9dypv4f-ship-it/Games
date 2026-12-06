# Raven Queen · Legendary

Art-only refinement of the exact [Raven Queen Tripo source](../../../assets-src/models/raven-queen.glb). Keeps the original crown, pale face, long cloak, full wing silhouette, claws, and distinctive raven-skull staff.

- [Battle-camera before/after](raven-queen-battle-closeup-before-after.jpg) shows the current model and revised art from the same 22° Sunny Park phone camera, optically cropped for inspection.
- [Original vs. repaint](raven-queen-original-vs-repaint.jpg) compares matched front, side, back and overhead viewpoints.
- [Team paint and motion](raven-queen-team-and-motion.jpg) shows the broad opposing blue/red wing sectors, violet mantle and six representative animation keys.
- [Contact FX](raven-queen-cast-fx.png), with [editable vector](raven-queen-cast-fx.svg): art-only gold/cyan/violet contact flash, meant to read from the battle camera at roughly 18–27 px. The animation hits at keyframe 9; the effect doesn't modify runtime timing, collisions or rules.
- `raven-queen.blend`: retained source scan, high/low meshes and packed textures, editable rig and six actions. The high LOD is visible by default. Select actions via the Action Editor.

## Art, rig and mobile budget

Lifted the face, crown and coat to pale lavender and lilac so the silhouette and cloth folds no longer merge into near-black at the battle angle. Broadened the faction mask across the shoulders and outer feather panels so team colours still show when the wings fold. Fine feather seams and underside details retain the dark values. The face stays neutral; the staff keeps its ivory skull, warm gold shaft and cyan inset. The mask defines team-tintable panels. Only the painted atlases and review renders changed in this pass: geometry, UVs, skin weights and animation buffers are byte-identical.

Original Tripo topology was retained through weld, outward normals, light relax and triangle-budget LODs. This scan has one connected surface. Original 38,096 tris / 27,877 vertices; welded master 18,690 vertices. Rest bounds are normalized to height 1, ground Z=0 in Blender, forward +Z in glTF.

Original queen action conventions: paired two-segment wings, measured staff shaft and skull (rigidly coupled), spine and chest, separate neck/head, hands and independent feet with a lagged flight flex. Soft foot weighting keeps the cloak stable. Runtime-compatible names at 30 fps: idle (0–60 hover loop), walk (0–32 flight-travel loop, no actual footstep cycle), attack (0–30, contact frame 9), hit (0–12), death (0–40), deploy (0–20).

One opaque diffuse atlas per LOD (1,024² / 512²), color RGB and baked shade in alpha, not transparency. Standard glTF geometry with EXT_texture_webp. Triangle caps: 12,000 / 5,000; maximum four normalized influences. The shade PNG and team mask are supplied for art integration. No shipped unit logic or asset was replaced.

| LOD | Triangles | Embedded WebP | Full GLB |
|---|---:|---:|---:|
| High | 11,998 | 323,118 B | 1,238,928 B |
| Low | 4,998 | 105,016 B | 662,676 B |

Both reimported in Blender 4.3.2 with unit rest height, all six clips, and 17 deform joints (18 edit bones including the root). The art file reopens with all color variants, shade and mask packed.
