# Magic / Spiral Star

A bright fantasy casting swirl; the frontal shape is the star and the movement is the curved bands. Two broad fuchsia/violet ribbons and one turquoise accent turn around a pale beveled star. Curl positions shift gently over a stable readable focal star. Use ordinary straight-alpha to keep the palette on bright surfaces; optional additive glow should remain a separate low-opacity halo only.

- 12 frames in row-major order, 4 × 3. High 512×384 with 128px cells; low 256×192 with 64px cells. Every cell includes transparent gutter (6px high / 3px low). The PNGs are straight-alpha sRGB.
- Sprite is frame 2 (zero-indexed); the animated PNG loops with the frame durations in fx.json. Use centered anchor, isotropic scale, nearest frame index, and clamped sampling; never sample neighboring atlas cells.
- Expected size: 24–100 CSS pixels per sprite. Use the low atlas on small effects; one atlas texture and one quad per impact. No programmed strobe or global light flash. Arena proof shows the same sprite on approved Sunny Park and Neon Rooftop board crops at 131px and actual 24px.
- Visual target only; no gameplay timing, lighting, combat or game code is changed.
