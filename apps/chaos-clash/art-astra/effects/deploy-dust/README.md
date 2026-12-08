# Deployment dust · Toy Enamel

Pale warm sand and pearl scallops drift over a low broken ground ripple. Soft top edges read on dark scenes; the warm umber edge separates the puffs from grass. The center remains open for a new unit’s feet. The matte dust, low silhouette and soft dots are deliberately different from a damage flash or expanding ability marker.

- `deploy-dust-atlas.png`: 512 × 384, 12 row-major frames, 4 × 3 cells of 128 px. The optional 256 × 192 low atlas uses 64 px cells. Straight RGBA sRGB, with fully transparent 8 px / 4 px guards. Sample within the active cell. Avoid unguarded cross-cell mipmaps.
- `deploy-dust-flipbook.png`: 128 × 128 APNG, one play through all 12 original frames. `deploy-dust-peak.svg`: editable vector for frame 5. `deploy-dust-keyframes-24-40-72.png`: actual-size ground/night sample sheet, frames 2, 5, 8 and 10.
- Place the cell center (0.5, 0.5) on the already-existing non-flying, non-tunneling ground touchdown. The stock visual delays touchdown slightly after appearance; the art starts at that touchdown rather than altering spawn timing. Keep the reference on the floor layer behind the model, using its camera projection if available.
- Normal source-over, no additive light or ground tint. The whole reference runs 443 ms one-shot, ending fully transparent; durations in `fx.json`. Keep the ring muted and layer the unit over it. It signals arrival, not damage or a radius of effect.
