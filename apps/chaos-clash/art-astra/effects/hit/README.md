# Directional hit · Toy Enamel

A compact, warm-ivory contact star with a caramel edge, a solid flash core and short travel-aligned streaks. The peak reads at the smallest preview even without additive blending; the low-alpha finish gives control back to the unit silhouette. This is a fictional hit cue at the *target*, not a muzzle flash or an indication of a new ability.

- `hit-atlas.png`: 512 × 384, 12 frames, row-major 4 × 3, 128 px square cells. `hit-atlas-low.png`: same timing and artwork at 64 px per cell, 256 × 192. The guards are fully transparent, 8 px / 4 px inside each cell. Decode straight RGBA; sample within the selected cell. Avoid unguarded cross-cell mipmaps.
- `hit-flipbook.png`: 128 × 128 APNG, 12 source-replacement frames, one play. `hit-peak.svg`: editable vector for frame 3. `hit-keyframes-24-40-72.png` previews frames 2, 3, 6 and 9 composited at actual sprite sizes over representative field/night colors.
- Anchor is the center of the cell, (0.5, 0.5). The authored long arm points right (+X in sprite coordinates); rotate to the existing visual direction if available, otherwise leave the spark in its default pose. Never infer projectile logic or aim from this artwork.
- Normal source-over, no additive pass required. Native emitter lifetime, target placement, damage and event delivery remain authoritative; the visual reference runs 180 ms total without looping, with the last frame empty. Use `fx.json` for exact timing.
