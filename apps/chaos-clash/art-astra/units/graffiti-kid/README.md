# Graffiti Kid — Epic street painter

Original art target for the existing Graffiti Kid. Oversized team hood and coat, warm peeping face, peacock bandana, team-paneled powder-denim joggers, thick cream street soles, candy-colored paint cans, and a broad team back panel. The warm fabric keyline, graphic pink/teal/amber paint stamp and colored pack are stylistic art. Narrow dark accents separate expressive eyes and seams, never occupying the main body.

The current card sprays a paint zone that speeds friends and slows enemies. The illustrative new stamp is a separate asset for that existing moment, not a larger zone or a change to damage, timing, targets, arena progression or triggering. Paint can and cloth trims are stylized shapes and colors only.

| Asset | Handoff |
|---|---|
| `graffiti-kid.blend` | Both tiers in the scene, neutral materials, six packed images, editable 19-joint rig and six 30 fps actions |
| `graffiti-kid-high.glb` / `graffiti-kid-low.glb` | 9,870 / 3,900 triangles, embedded 1024² / 512² atlas |
| `graffiti-kid-albedo.png` | Neutral painted RGB, same UV layout both tiers |
| `graffiti-kid-shade.png` / `-shade-low.png` | 1024² / 512² RGB with painted light/shade in alpha; preserve alpha if converting |
| `graffiti-kid-team-mask.png` | 1024² exact non-color binary team mask |
| `graffiti-kid-team-blue-proof.png` / `-team-red-proof.png` | Same geometry/atlas proof, not needed as extra runtime downloads |
| `graffiti-kid-paint-stamp.svg` / `.png` | 256² RGBA illustrative effect image; independent of team tint and UI |

**Orientation and color.** Blender +Z up, −Y forward; glTF +Y up, +Z forward. Rest height normalized to one and both shoes sit at floor zero. Match gameplay display height at integration, not the image composition. Neutral `team_tint` lives on the hood dome, hoodie, sleeves, jogger panels, sneaker stripe and exterior pack. The powder-blue denim inserts, mint bandana, paint splats, can colors, apricot complexion and glowing eyes remain fixed. Use the existing albedo-shade and tint treatment before adding extras; no special reflection or texture shader is required.

**Clips.** `idle` 49 frames, `walk` 33, `attack` 34 (shake/wind-up 7–10, raised/aimed gesture 15–23), `hit` 18, `death` 45, `deploy` 27. Locomotion cycles loop in place. Hand/can, cloth tail and backpack have separate secondary pivots. These are authored poses only, not game cooldown or targeting changes.

**Review.** Studio and battle before/after compare unmodified native model geometry with the new GLB at measured 3.417676-unit mesh height and zero hover. The battle JPG is a shared 22° portrait camera optical close-up, not a changed gameplay camera. The team sheet compares both team skins in the same review pose plus raised and back views. Preview the 256² mark as one broad graphic under the existing footprint; avoid layering full-screen or looping opacity. The paint proof shows the layer isolated from the scene.
