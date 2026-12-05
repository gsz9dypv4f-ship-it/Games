# Rocket Kid — original hoverboard rider

Art-only replacement target for the existing Rocket Kid. The character keeps the same racing goggles, scarf, hoverboard, cheeky expression and chunky cartoon firework silhouette. Rounded helmet, silhouette-first facial features and simplified color blocking make it readable from the high battle angle. Apricot skin, slate denim, yellow scarf, aqua lenses and bright toy details are fixed. The faction atlas uses bright coral or sky blue across the helmet and jacket, with a brighter matching enamel panel on the main rocket pack. Fixed pack hardware stays slate-blue so the coloured facing remains readable. Trim, eyes and goggles still carry the darkest values. This model does not change what the card can target or how it moves, deals damage, or animates in the live game until integrated.

| Deliverable | Geometry / atlas | Notes |
|---|---:|---|
| `rocket-kid.blend` | High + Low, packed images | Neutral working skin, review lights/cameras, 18-joint rig, six editable 30 fps actions |
| `rocket-kid-high.glb` | **9,869** triangles / **1024²** | Single skinned mesh; 3 material regions |
| `rocket-kid-low.glb` | **3,899** triangles / **512²** | Same bones/actions; fewer bevel, knit and prop accents |
| `rocket-kid-albedo.png` + `-shade.png` + `-shade-low.png` | 1024² / 1024² / 512² | Painted base and packed-style warm shading in alpha; preserve channel packing on compression |
| `rocket-kid-team-mask.png` | 1024² | Exact atlas-coordinate binary mask, noncolor; coverage unchanged |
| `rocket-kid-team-blue-proof.png` / `-team-red-proof.png` | 1024² each | Artwork proof variants, not extra required runtime textures |

- **Coordinate system:** Blender Z up, forward −Y; normalized export in glTF Y up, +Z forward. Rest height ≈1 unit; lowest point of the board sits at floor zero, and shoes contact the board, not the world floor. No extra static hover offset baked in; keep the game's existing art-scale/hover relationship. Same alignment across LODs.
- **Faction paint:** Neutral `team_tint` on helmet, jacket, shoes and rear case enamel. White mask areas are tints; black areas include skin, pupils, goggles, scarf, board, soles and fixed glow. Team proof UVs are identical. The revised atlas changes colour and value only; UVs, material regions, rig and every non-atlas GLB buffer remain intact, so the mask needs no new team regions. Keep fixed lamp/glow material independent of allied/rival mask. Existing gameplay ground rings remain separate.
- **Clips (30 fps):** `idle` 49 frames (gentle hover), `walk` 32 (board carves without baked forward travel), `attack` 30 (wind-up, clear cartoon gesture at 13, follow-through), `hit` 16 (short recoil), `death` 44 (stylized tilt/fall), `deploy` 27 (settle and bounce). Frame numbers describe art markers, not simulation timing. Origin and joints are consistent across both LODs. Do not infer actual flying mechanics from the board's hover.
- **Readability:** The cheek, eye, and broad jacket occupy separate values; goggles are a distinct upper silhouette instead of covering the eyes. The low tier preserves face, jacket, shoes, board and prop shapes before dropping seams or fasteners.

## Review images

- `rocket-kid-battle-closeup-before-after.jpg` shows current game art and revised art in the same local Sunny Park scene and fixed 22° portrait battle camera. Optical crops keep the same camera rays; unit size is 2.252 arena units plus the existing 0.455-unit display hover. Nothing is deployed.

- `rocket-kid-studio-before-after.jpg` and `rocket-kid-battle-before-after.jpg` compare exact native model geometry with the new art using a shared camera, scene, height and display hover. The latter uses the portrait battle transform plus a common optical close-up, not an in-game screenshot or a gameplay modification.
- `rocket-kid-team-and-views.jpg`: same pose/camera for red and blue, plus a raised/readability view and opposite-side silhouette.
