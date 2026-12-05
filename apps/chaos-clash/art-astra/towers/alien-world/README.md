# Alien World · Tower set

Two towers evolved out of the arena's coral limestone and luminous jade pools. The **king** grows in overlapping enamel scales around a tall three-prong crown and living mint crystal. The **princess** uses a compact spore pod, a clearly forward-facing mint lens and a pair of swept shell crests. Warm ivory and dusted orchid keep the stone legible against Alien World's darker magenta floor. The large glazed surface, rather than an aura or footing ring, carries the blue or red faction.

## Source and exports

- `alien-world-towers.blend`: packed authoring file; both roles, both LODs and all four anchored states. The current high-detail runtime reference meshes are isolated in a hidden collection.
- `{king,princess}-{intact,chipped,severe,rubble}.{high,low}.glb`: uncompressed portable glTF handoff. +Z is forward, Y is up, foundation origin is (0,0,0). Intact assets are normalized to height one. Chipped, severe and rubble use the same transform with their authored bounds (rubble is shorter). **Do not normalize each state separately.**
- Existing placement dimensions are preserved: scale the king by 6.0047 and princess by 3.9956. Apply the existing tower anchor and faction-facing rotation. These static state exports don't change damage thresholds, aim/recoil, game colliders or FX; sprite/sound/animation hookup is outside this art change.
- One embedded shared atlas for each GLB: 1024² high or 512² low. The three materials share that image (opaque stone, team enamel, and steady mint emissive). Baked-style banding, fine growth striations and surface color are painted rather than a separate AO/normal texture. `*-team-mask-1024.png` is white only for the team scales; keep the mint veins and ivory stone independent. The blue/red 1024² atlases are visual proofs, not an extra runtime texture requirement. For a phone shader use the `team_tint` material or reserve one atlas/mask channel; the other two materials must stay unmodified.

| Role / state | High triangles | Low triangles |
|---|---:|---:|
| King / intact | 16,564 | 6,008 |
| King / chipped | 16,804 | 6,264 |
| King / severe | 16,810 | 6,494 |
| King / rubble | 3,504 | 1,776 |
| Princess / intact | 13,524 | 4,964 |
| Princess / chipped | 13,764 | 5,220 |
| Princess / severe | 14,070 | 5,656 |
| Princess / rubble | 3,304 | 1,646 |

## Comparisons

- `battle-camera-before-after.jpg`: calibrated optical crops using the live 22° portrait battle transform, source tower anchors and faction yaw. The new and legacy red towers share the same studio floor, lighting, scale and camera. The current red scan uses a bake of the existing team-color rule, without live outline, VFX or HUD.
- `four-state-before-after.jpg`: intact, chipped (<67%), severe (<34%) and rubble at the same anchor and optical framing. The original high scan is unchanged at both living damage thresholds; the old rubble follows the existing procedural stump/debris. The new set moves from local shell chips and hairline splits, through a broken rim and displaced flakes, to a low mineral stump and recognizable team-shell shards.
