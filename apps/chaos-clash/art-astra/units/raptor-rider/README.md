# Raptor Rider · Rare

Approval art from the exact [existing Raptor Rider Tripo mesh](../../../assets-src/models/raptor-rider.glb). Retains the original mechanical reptile silhouette, talons and tail, pilot, goggles and backpack. No replacement geometry, rules or shipped assets.

- [Original vs. repaint](raptor-rider-original-vs-repaint.jpg): front, side, back and battle angle at matching scale.
- [Team paint and six motion keys](raptor-rider-team-and-motion.jpg): blue and red team enamel on the original armor and saddle panels. The rider's yellow-green skin, warm leather and red/amber fixed optics remain independent.
- `raptor-rider.blend`: editable cleanup master, high/low meshes, shared runner rig, six named clips, and packed textures. High is visible at rest. Toggle LODs in the Outliner and select actions in the Action Editor.

## Art and runtime handoff

Pale glacier-steel neck and chassis panels, a honey leather harness and chartreuse rider keep the silhouette readable at phone scale. The wider original skull, saddle, outer flanks and shoulder panel take the team-color mask. This puts a readable block of color on the top of the companion and the top/side plates, rather than relying on a tiny stripe or changing skin/glows. A runtime shader that honors the separate mask is integration, not included.

Used the original color UVs; welded split seam vertices, checked topology islands/loose fragments, recomputed normals and relaxed scan ripples gently without replacing the original design. The original is one connected scan: there were no floating islands to remove. It was 39,212 triangles / 23,678 vertices; the cleaned master has 19,574 vertices before decimation.

One opaque atlas per LOD: color RGB, baked sky shade in alpha (not opacity). 1,024² high / 512² low. Standard glTF geometry with EXT_texture_webp for the atlas; no external PBR textures or live model replacement. Separate mask and grayscale shade are supplied for look integration. Both LODs face glTF +Z with feet at 0 and unit rest height.

The existing runner joint map is used, with defined pelvis/spine/neck/head, two tail bones, two 3-joint legs and rider torso/head following the saddle. Painted optical plates are kept with the skull, claws with their feet, rider and upper tail on their own chains. Six keyframed 30 fps actions: idle (0–60 loop), walk/run-in-place (0–32 loop), attack (0–30, snap at frame 9), hit (0–12), death (0–40), and deploy (0–20). Gameplay charge speed and real-device performance are not modified or asserted.

Strict limits: ≤12,000 high / ≤5,000 low, up to four normalized weights per vertex.

| LOD | Triangles | Embedded WebP | Full GLB |
|---|---:|---:|---:|
| High | 11,998 | 271,058 B | 926,548 B |
| Low | 4,998 | 101,056 B | 468,972 B |

Blender reimport confirmed both atlases, six clips, 14 GLB deform joints and at most four normalized influences. The editable rig adds a non-deforming root (15 bones total). Measured in-place run stride: 0.3252 × rest height per step.
