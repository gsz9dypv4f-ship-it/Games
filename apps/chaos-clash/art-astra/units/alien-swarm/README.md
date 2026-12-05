# Alien Swarm · Scout Critter

One critter for the existing Alien Swarm card. This is the original Tripo sculpt, not a substitute: compound eyes, six armoured claw legs, crown, fangs and luminous head spots retain their proportions. Lilac chitin lifts the main body against both Sunny Park grass and the darker arenas while violet seams preserve the sculpt. Green organs, eyes and fangs are fixed colours. The blue/red read is intentionally on the neutral forecrest, the existing mechanical greaves and the broad bordered dorsal saddle paint, not on the skin, face, or lighting.

- **Runtime mesh:** one skinned character and one atlas per LOD, 2,998 high and 1,198 low triangles within the strict swarm caps, +Y-up / +Z-forward glTF, feet at ground height, normalized height 1. Six two-bone legs articulate from a root/body skeleton. No physical hitbox or swarm size change.
- **Texture:** one 1024² high or one 512² low albedo WebP. RGB is sRGB neutral paint, alpha is baked shade, not transparency. Keep opaque. The standalone grayscale team mask is sampled with the albedo UV; white means an eligible armour pixel and black preserves original paint/bioluminescence.
- **Source:** the packed Blender file includes welded original sculpt topology, both reduced LODs, painted source UVs, shading, team variants and the six editable actions. Prefer these clips over legacy procedural bone mapping. Preserve animation phase between LODs.

| Clip | At 30 fps | Notes |
| --- | ---: | --- |
| idle | 0–60 | Light breathing and individual leg taps. |
| walk | 0–32 | Alternating front/rear left + middle right, then mirror. The grounded tripod moves back linearly in unit space; the lifted one swings forward and clears the floor. |
| attack | 0–30 | Anticipation, bite at **frame 9**, recoils to neutral. |
| hit | 0–12 | Quick flinch, uneven recover. |
| death | 0–40 | Rolls onto its back and curls legs; engine owns despawn timing. |
| deploy | 0–20 | Joint compression, rebound and settle. |

For synchronized crawl, advance about 0.145 body heights per half cycle (measured toe travel 0.132–0.155) on the nominal animation rate. Combat direction is the engine's; the artwork doesn't move the unit forward. Team-mask previews use the same model without a ring. The matched studio before/after uses the same scale and angles as the original scan. The separate native Sunny Park close-up uses the original 22° camera, six enemies per side and the game outline.
