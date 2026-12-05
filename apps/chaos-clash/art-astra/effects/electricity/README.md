# Electricity · Arc Burst

Bright toy-enamel electric arcs with wide white-cyan flash arms, a broad soft blue field, a luminous expanding broken ring and a dissipating tail. The angular cyan backbone stays distinct from the round shockwave and readable on grass as well as neon paving. The flash is local to the sprite, not a change to screen exposure or camera shake.

- 12 row-major frames, 4 × 3. High 512×384 / 128 px cells; low 256×192 / 64 px cells. Straight-alpha sRGB. Preserve fully transparent 6 px high / 3 px low gutters. Center anchor (0.5, 0.5). Existing 12 nominal fps, 1,000 ms cycle and preview loop metadata kept; actual gameplay event/render lifetime remains unchanged.
- Frame 2 (zero-indexed) is the preview sprite/contact flash. Frame 5 demonstrates the larger ring; frame 9 shows settle. Day/night proof holds every phase at 104 CSS px so the contrast/scale is not produced by resizing a static artwork per frame. An unscaled 24 px sample is also shown.
- Typical in-game art target 56–80 CSS px, major presentation 96–112 px, only 24–40 px for restrained fallback. Use ordinary source-over: the halo and ring are already baked into the one composited atlas. An additional global bloom, strobe, range marker or full-screen flash is not part of this design.
- Use existing event placement, blend and timing constraints where applicable; artwork only, no alteration to gameplay, world illumination or renderer code.
