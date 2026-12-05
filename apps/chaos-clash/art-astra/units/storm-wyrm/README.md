# Storm Wyrm · Tempest enamel

Refinement of the existing Tripo Mythic, sourced from the original Storm Wyrm GLB. No replacement anatomy: the scan still owns the face, horn sweep, talons, asymmetric tail silhouette and distinctive elevated wings. The body is now **mid azure and periwinkle**, with enough lift in crevices to stay legible over the battlefield. Wide painted wing membranes give both teams a much larger shape than a belly badge or tiny trim accent would.

[Native scan vs. proposed studio art](storm-wyrm-before-after.jpg) · [Turnaround](storm-wyrm-turnaround.jpg) · [Team proofs](storm-wyrm-team-proofs.jpg) · [Battle-camera optical proof](storm-wyrm-optical-team-check.jpg)

## Production artwork

| File | Triangles | Texture image | Rig |
|---|---:|---|---|
| [High LOD](storm-wyrm.high.glb) | 15,900 | 1024 × 1024 | One skinned mesh, one shared atlas, six clips |
| [Low LOD](storm-wyrm.low.glb) | 5,900 | 512 × 512 | Same skeleton/clips, simpler wing trim |
| [Packed Blender](storm-wyrm.blend) | Editable high + low | Atlases packed, neutral and team proofs included | Head, four legs, segmented wings and tail |

Both LODs stay under the stricter 16,000 / 6,000 Mythic limits, including all trim. The original scale/forward conventions are kept (Blender −Y, glTF +Z, floor pivot). The painted trim raises the outer contour slightly; keep the live scale/hover/camera sizing and do not add the debug-fixture scale twice. Toggle the low LOD in the Outliner and unmute one NLA action at a time for Blender review. Each GLB includes the full set at 30 fps: **idle**, **walk** (airborne travel), **attack**, **hit**, **death** and **deploy**. There is no translation requirement in the walk art loop because motion stays game-owned.

## What changes color

- **Team paint:** both sides of both broad wing membranes, outer enamel ribs, and the raised brow crest. Neutral armor is steel blue-gray; blue proof is clear cobalt/sky and red proof is coral/berry. There is a separate binary paint mask. The two team examples are identical outside the mask.
- **Elemental storm:** independent bright cyan-white channels, with broad modeled lightning forks on the wings, face pickouts and jaw seams. These do not change team color. The original body's cyan texture veins are retained and more legible; the forehead and outer edge do not have to read solely from those cyan details. The wing shapes, channels and crest do not rely on fullscreen bloom.
- **Shared atlas:** retains the Tripo UV layout after a fixed remap; the original color map is lifted and regraded, with a narrow strip for the modeled enamel and storm details. Albedo and shade are provided separately, with a painted shade signal in alpha. The GLB material remains opaque. Don’t make the body transparent to display the shade map.

## Camera proof and gameplay

The optical proof uses the native game portrait camera transform and 22° vertical FOV, the stock unit’s scale and hover, and the same measured optical crop on the stock and new meshes. This is a neutral studio quality check, not a claim of a live deployment. The animation and trim are only art options. Existing Tempest Dive, attack logic, faction ring and shader behavior stay untouched.
