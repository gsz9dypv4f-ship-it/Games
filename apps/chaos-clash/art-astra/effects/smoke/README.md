# Lavender smoke

Soft gray-lilac smoke separate from the amber impact. Large overlapping lobes drift upward, separate into wisps and fade. Contour shading stays legible over light and dark flooring without using black or flame.

- [Four annotated keys and battlefield size checks](smoke-keyframes-and-scale.jpg): normal blend on Sunny Park grass and Neon Rooftop tiles at 24, 48 and 72 CSS px. Start at 48 px; a 24 px puff can support another cue but should not be used as a primary warning.
- [One-play APNG preview](smoke-preview.png): 12 frames over 908 ms. See [timing and layout metadata](fx.json).
- [Editable artwork](smoke-editable.svg): row-major vector groups with no external inputs.
- High: 512 × 384 RGBA with 128 px cells. Low: 256 × 192 RGBA with 64 px cells. Both are 4 × 3, row-major, frame 1 upper left. Transparent padding at least 3 px high and 2 px low. Use centered (0.5, 0.5) anchor, sRGB, straight alpha, normal/source-over blend, no loop. Vertical drift is authored inside each cell; the anchor stays fixed.

No game code, timings, or effects triggers changed.
