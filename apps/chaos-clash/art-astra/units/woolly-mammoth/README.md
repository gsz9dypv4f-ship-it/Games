# Woolly Mammoth · Epic

Original sculpt for the existing building-seeking trample tank. The stock Mammoth is segmented procedural geometry, not a Tripo mesh. The new coat combines oat and honey wool, an apricot trunk and sweeping ivory tusks. Team paint covers the broad riding blanket, brow harness, quilt ties and ankle bindings. Ivory, eyes, gold stitching and ice medallion remain fixed.

- [Native battle closeup, before / after](woolly-mammoth-battle-closeup-before-after.jpg): the same local Sunny Park scene, actual portrait FOV 22°, both team placements unchanged. The comparison restores both models to the captured stock visible rest height of 5.9325 game units. The redesign is wider and longer to accommodate the coat, tusks and broader saddle: no collision, attack, placement, or radius change is included.
- [Matched studio views and liveries](woolly-mammoth-turnaround.jpg): native stock then redesigned asset from matching front and high angles, plus opposite-team detail and rear views.
- [Motion keys and impact art](woolly-mammoth-motion-and-fx.jpg): six poses and a separate cyan frost trample accent, supplied as SVG and 192 px PNG. Proposed target about 26–43 CSS px, anchored around the forward trunk/ground at contact. This is a visual cue only, not a damage type, status effect, or gameplay timing change.

## Model handoff

The editable Blender file packs six atlas/proof images, both skinned LODs, materials, NLA actions and the studio collection. The 24-joint armature has root/body, neck/head, four blended trunk joints, ears, two tail joints and three bones per leg. Both GLBs reimport with all six motions, normalized skin, at most four weights per vertex, and ground-origin +Z-forward rest bounds. The dimensions are normalized to one unit high. Local comparison reapplies the game scale.

Source actions are authored at 30 fps. Idle and walk loop; walk is in-place.

| Clip | Source frames | Pose intent |
|---|---:|---|
| idle | 1–57 | Breathing torso, swinging trunk, ear and tail flicks |
| walk | 1–37 | Heavy paired tread, trunk and hip follow-through |
| attack | 1–32 | Lift, sweep and stomp; forward beat at frame 11 |
| hit | 1–18 | Heavy recoil with trunk and ear lag |
| death | 1–45 | Sag and roll sideways |
| deploy | 1–30 | Drop, four-foot landing and settle |

Each model uses one WebP and three opaque ranges: fixed paint, fixed glows and neutral team fabric. RGB is neutral color; alpha is linear authored shade, not transparency. The UV-matched team mask is supplied for a future unified shader. Proof PNGs are demonstrations, not runtime texture loads.

| LOD | Triangles | Atlas | Embedded WebP | Full GLB |
|---|---:|---:|---:|---:|
| High | 15,997 | 1024² | 31,340 B | 776,520 B |
| Low | 5,995 | 512² | 13,374 B | 421,144 B |

Both exports were reimported into Blender and sampled across every clip; package checks covered packed images, finite skinned vertices, animation presence, bone count, rest bounds and weight limits. Actual mobile profiling remains integration work. No changes to game code or live assets.
