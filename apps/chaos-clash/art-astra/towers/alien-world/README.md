# Alien World · Quartz Bastions

The first proposal read like mushrooms from the match camera. This replacement has four visibly separate parts: a broad stepped foundation, tall ivory-lilac stone body, projecting enamel top deck with a mint-lit ring, and a distinct armored turret. The King has two forward-facing fantasy focus emitters around a floating-looking faceted crown crystal; the Princess has a single broad mint projector on a smaller hexagonal tower. Glowing carved glyphs, fractured lavender stone and mint quartz carry the Alien World motif without rounding the silhouette into a bulb. Faction enamel spans the roof and body inset panels; the mint quartz is independent.

## Source and exports

- **Blender:** alien-world-towers.blend contains both roles, all four damage states and both LODs as editable models; stock reference meshes are isolated in a hidden collection. The red King/blue Princess display collection is for preview only.
- **GLBs:** king/princess × intact/chipped/severe/rubble × high/low. Grounded origin at (0,0,0), Y up, +Z forward; high intact bounds match existing widths and depths and normalize to height one. The low silhouette is derived at the same scale, origin and pivot. Apply the stock world-space heights (King 6.0047; Princess 3.9956) and the existing station/faction rotation. Do not re-normalize damage variants. Each standing export has a separate rigid turretPivot node centered on its ring, with no baked gameplay movement; rubble is static. Game telegraph, aim, recoil, collisions, pixel effects and damage timing are not changed here.
- **Textures:** one embedded 1024² high or 512² low shared opaque atlas per GLB. Separate enamel, stone and mint emissive materials share the image. The optional 1024 team mask identifies the two neutral team swatches; equivalent red/blue atlas variants demonstrate intended faction paint. Team hue never affects the mint recesses or ivory edges. The stone texture includes subtle painted banding rather than a separate normal or AO texture.

| Role / state | High triangles | Low triangles |
|---|---:|---:|
| King / intact | 6,412 | 3,964 |
| King / chipped | 6,756 | 4,220 |
| King / severe | 6,608 | 4,084 |
| King / rubble | 2,184 | 1,324 |
| Princess / intact | 4,812 | 3,058 |
| Princess / chipped | 5,156 | 3,314 |
| Princess / severe | 5,564 | 3,478 |
| Princess / rubble | 1,928 | 1,124 |

## Matching proofs

- **battle-camera-before-after.jpg:** native red scanned tower, previous PR proposal, redesigned red and redesigned blue. It uses the native 22° portrait battle camera transform with a fixed optical crop and matched pose/size per role and faction. The current red studio scan has the reference color custom in-game shading approximated by a tint bake; no HUD is present.
- **four-state-before-after.jpg:** matching portraits for intact, chipped, severe and rubble. The native scans lack separate living damage-state meshes; their living repeats are intentional. Newly authored chips appear in the panels, severe damage shortens one of the king emitters and damages the princess projector, and rubble replaces the tower with a low fractured base.
- **arena-board-before-after.jpg:** the same approved Alien World Blender scene and native portrait camera with previous/revised tower art swapped at all six anchor points. This is a look-target art proof, not an implemented game build.
- **native-alien-phone-before-after.jpg:** actual local game renderer and 390 × 845 battle viewport, with native stock, previous proposal, and revised models swapped at the same anchors. The bottom row enlarges the blue King and red Princess, without changing their camera or relative scale. This is a preview, not a live game change.
