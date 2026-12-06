# Baked arena integration

Approved Blender target (left) and local game renderer (right), at 390×845 with the production 22° battle camera and Medium quality. The right side is a deterministic local battle fixture using the production world, terrain, units, and HUD. It is not a recording of a played or online match, nor a performance test on a physical phone. Tower and effects changes belong to separate integrations.

- [Neon Rooftop](neon-approved-vs-runtime-medium.jpg) · [Actor fill before/after](neon-actor-fill-review.jpg)
- [Junkyard](junkyard-approved-vs-runtime-medium.jpg)
- [Alien World](alien-approved-vs-runtime-medium.jpg)
- [Lab](lab-approved-vs-runtime-medium.jpg)

Only the selected arena loads. Its layout and compressed meshes are shared across quality tiers, with tier-specific mipmapped KTX2 lighting textures. The previous procedural scene remains the fallback, and scene replacement only occurs outside active matches. Sunny Park retains its existing path.

| Arena | Medium download | Low download | Static ground/props triangles |
| --- | ---: | ---: | ---: |
| Neon Rooftop | 1.466 MB | 1.024 MB | 57,372 |
| Junkyard | 1.323 MB | 0.941 MB | 49,473 |
| Alien World | 1.472 MB | 1.042 MB | 95,475 |
| Lab | 1.317 MB | 0.882 MB | 46,157 |

Download counts are the manifest, two meshes, and the two textures used by that tier. They do not include the rest of the game.
