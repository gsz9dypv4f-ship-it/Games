# Chest workshop

Five original Bright Toy Enamel reward chests. Chunky fittings, simple distinct crests, softly painted edges and damped opening motions. The transparent silhouettes were checked on blue UI tiles at 40 and 56 px.

| Kind | Identity | High triangles | Low triangles |
|---|---|---:|---:|
| Wooden | Honey timber barrel lid, brass travel fittings and aqua trail lock | 2,840 | 2,390 |
| Silver | Faceted frost-blue gable, silver bumper corners and crystal seal | 3,080 | 2,390 |
| Gold | Golden vault with a crown ridge, amber cheeks and mint inset | 3,140 | 2,390 |
| Legendary | Violet pagoda lid with pale-gold spines and a compass jewel | 2,804 | 2,390 |
| Chaos | Teal rift chest with coral horns, ultraviolet seal and lime energy core | 3,040 | 2,390 |

## Files and integration

For each kind `wooden`, `silver`, `gold`, `legendary` and `chaos`:

- `chest-<kind>.blend`: packed, editable Blender source; High and Low meshes, cameras, lights, `idle` and `open` actions. The closed pose is saved. The two meshes are `chest_body` and `chest_lid`; the lid pivot is already on the back hinge.
- `chest-<kind>-high.glb`, `chest-<kind>-low.glb`: opaque, ground-normalized, Y-up, +Z forward. Two rigid meshes share one RGBA WebP atlas (1,024 or 512 px). Atlas RGB is sRGB painted color; A is the linear baked shade guide, not transparency. No normal map or independent effects draw.
- `chest-<kind>-closed.png`, `chest-<kind>-open.png`: transparent 320×320 PNG renders, front three-quarter view. Use closed for slots and open for the settled/reduced-motion state. Both use the same fixed view direction; keep the **base of the chest** at the same stage contact if swapping bitmap states.
- `idle` is closed and still. `open`, sampled at 30 fps, pauses for 4 frames, swings past the catch to 120° at frame 15, settles to 112° by frame 25 and holds through frame 29. No skeletal or procedural reward effects baked into the asset. The existing UI can use the PNGs; do not run the legacy automatic triangle-cut on the new GLBs if playing the authored hinge clip.

`chest-rarity-and-poses.jpg` compares all rarities closed and open, plus two phone icon sizes. `gold-chest-screen-before-after.jpg` compares the current game’s actual Gold Chest opening capture to two local, art-only UI mockups showing the new closed and open gold chest. These files have not been integrated or deployed.
