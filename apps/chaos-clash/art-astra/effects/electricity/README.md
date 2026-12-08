# Electricity / Arc Burst

White-cyan toy-enamel lightning with one readable backbone and three substantial welded forks. Opaque cyan rim and white branching core have stable brightness; side forks and diamond caps drift continuously. Normal straight-alpha is the default and reads on bright grass; a lower-opacity additive pass is optional only as a separate halo on dark surfaces.

- 12 frames in row-major order, 4 × 3. High 512×384 with 128px cells; low 256×192 with 64px cells. Every cell includes transparent gutter (6px high / 3px low). The PNGs are straight-alpha sRGB.
- Sprite is frame 2 (zero-indexed); the animated PNG loops with the frame durations in fx.json. Use centered anchor, isotropic scale, nearest frame index, and clamped sampling; never sample neighboring atlas cells.
- Expected size: 24–110 CSS pixels per sprite. Use the low atlas on small effects; one atlas texture and one quad per impact. No programmed strobe or global light flash. Arena proof shows the same sprite on approved Sunny Park and Neon Rooftop board crops at 131px and actual 24px.
- Visual target only; no gameplay timing, lighting, combat or game code is changed.
