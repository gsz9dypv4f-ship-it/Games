# Flame | Bright Toy Enamel FX

An orange and magenta spell flare with three enamel tongues, a cream-hot core and a few warm motes. A broad orange-pink light column and two offset ground-wave rims breathe with the foreground flame. The anchored footprint stays steady and the loop returns smoothly from frame 12 to frame 1.

- **atlas.png**: 512 × 384 straight RGBA. Twelve 128 × 128 cells, four columns and three rows, left-to-right then top-to-bottom.
- **atlas-low.png**: 256 × 192, same timing and layout with 64 × 64 cells.
- **preview.png**: transparent 128 px APNG, twelve frames, infinite loop.
- **contact-sheet.png**: four keyframes, plus 24, 40, 72 and 88 CSS px readability on representative grass and dark tile.
- **fx.json**: 74 ms per frame, 888 ms cycle, loop enabled, center pivot (0.5, 0.5), zero-based peak preview frame 3.

**Use 88 CSS px for the spell flare.** Composited at that size onto the same 390 × 845 Sunny Park fixture as the stock effect, the revised art is visibly **76 × 71 px** versus **58 × 47 px** stock, using the same max-per-channel sRGB difference ≥12/255 threshold. Treat the 24/40 px views as low-size markers, not as the intended spell scale.

Blend normal/source-over, straight alpha. The glow/rims are built into one bounded sprite across the cycle, avoiding additively over-bright overlaps and extra full-screen layers. Use a clamp or cell inset for atlas sampling and stop the loop when the existing event clears. Optional reduced-motion fallback: hold frame 4 briefly, then fade the whole sprite. No game timing or event code is included.
