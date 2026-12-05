# Street Brawler · revised Tripo art

The input is the exact existing [Street Brawler Tripo scan](../../../assets-src/models/street-brawler.glb), not a substitute model. See the [matched turnaround and battle angle](street-brawler-original-vs-repaint.jpg), then [team swatches and six animation poses](street-brawler-team-and-motion.jpg).

- Kept the same face, hair, asymmetric titanium arm, hoodie, lit fists, baggy trousers and trainers. Welded duplicate vertices, checked for degenerate/loose geometry, recomputed normals, and gently relaxed scan ripples. The scan is a single connected component; there were no floating pieces to delete.
- Repainted the original UVs for stronger battle contrast: rich charcoal, warm skin, electric cyan glove cores, light blue titanium edge bands and warm plated-arm accents. The blue/red proof spreads saturated team paint across the hood, the wide pointed back yoke and the broad front cloth flashes; the mask excludes skin and cyan emitters. The default atlas is neutral.
- Both LODs use the same 19-deform-bone skin (plus an editable root in Blender) and up to four weights per vertex. Rest height 1, feet at the origin, front +Z in glTF. Attack contact is at frame 9. Measured in-place walk stride is 0.2261 × character height per step; clip timing can be checked against the shipping battle controller at integration.
- One atlas per LOD: RGB is painted color, alpha is baked soft shade, not opacity. Materials are opaque. The included grayscale shade image is available to other tools. Geometry is standard glTF; texture storage uses EXT_texture_webp. No external metal, roughness or normal map is required.
- The .blend packs the cleaned editable source mesh, both LODs, six named actions, four preview materials, mask and shade. The high LOD is the visible mesh at rest. Switch LODs in the Outliner and select a clip in the Action Editor.

| | Original Tripo | High | Low |
|---|---:|---:|---:|
| Triangles | 37,994 | 9,998 | 3,998 |
| Atlas | 4,096² | 1,024² | 512² |
| Animated clips | 0 | 6 | 6 |

Clips at 30 fps: idle (0–60, loop), walk (0–32, loop), attack (0–30), hit (0–12), death (0–40), deploy (0–20).

This is an art review package only. The current game shader may tint cyan and pale panels globally; applying the dedicated cloth mask in-game is separate integration work. No game logic or shipped files have been replaced here.
