# Firefly Drones | Common swarm flyer

Original art based on the native procedural Firefly: an oversized lime lightbulb behind a ceramic insect chassis, bright paired optics, twin antenna tips and four visible wing petals. Large two-piece elytra and lower cheek panels make the team read mostly from above. The cream-silver body and pale flight surfaces remain distinct from the board; fixed lime/gold eyes and abdomen never turn blue or red.

| Asset | Geometry | Texture / skin |
|---|---:|---|
| `firefly-drones.high.glb` | 2,984 triangles | One embedded 1024² atlas, one 12-joint skin |
| `firefly-drones.low.glb` | 1,190 triangles | One embedded 512² atlas, one 12-joint skin |
| `firefly-drones.blend` | High and low with packed maps and studios | Blender Z-up, forward −Y |

One drone per GLB, not four drones fused together. Four are spawned by the existing card; this art does not alter placement, hitboxes or movement. glTF +Y-up/+Z-forward, normalized vertical size 1, feet/landing point at Y=0; proof height 0.766667 world units and +1.17 existing hover. The six named clips are `idle` (quick wing beat), `walk` (airborne bank/forward flight), `attack` (light-up body snap; combat logic remains external), `hit`, `death` (pinwheel collapse) and `deploy` (unfold/pop). Individual wing pairs, antennae, elytra and abdomen are articulated.

The atlas's alpha is shade data and stays opaque. There is no required additional texture, dynamic light or wing transparency. Low mesh recommended by default: four members then cost 4,760 triangles total. The three authoring/material regions reuse the same atlas; geometry color and opaque painted wings give readable fallback without bloom. If the runtime budgets for it, the fixed emitter can bloom on High. Team mask includes only the shells and cheeks. Gold-lime inserts and pearlescent wings preserve their color for both teams.

The large before/after studio proof reuses the original native high-tier mesh, exact game-camera angle and 22°-derived perspective, world height and hover. All three frames use the same widened crop so the new wings are visible. The turnaround and color sheets show authored forms in detail. `firefly-drones-swarm-formation.jpg` is a neutral studio reference for the four exact spawn offsets, not a substituted game build or an animation. No game code.
