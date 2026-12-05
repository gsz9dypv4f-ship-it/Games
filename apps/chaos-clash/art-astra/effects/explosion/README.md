# Amber explosion

An original bright-enamel contact burst: a broad, white-hot transient flash over expanding amber lobes, a bright double shockwave, and chunky ember gems. Cosmetic flipbook only; no effect trigger or game timing changes.

- [Four annotated key frames and battlefield size checks](explosion-keyframes-and-scale.jpg): normal blend on Sunny Park grass and Neon Rooftop tiles at 48, 96 and 144 CSS px. Use 144 CSS px for a large Plasma Bomb-scale impact, up to 168 CSS px for a larger set-piece impact. At the same sampled moment as the native local fixture (new frame 5 at +156 ms / native stock at +160 ms), that 144 px draw produces a 123 × 114 px visible footprint versus stock’s 85 × 82 px, using the same 12/255 per-channel difference threshold over the clean board. This draw size includes transparent padding, not a hit radius.
- [One-play preview](explosion-preview.png) (APNG): 12 frames over 644 ms. See [timing and layout metadata](fx.json) for individual frame holds.
- [Editable artwork](explosion-editable.svg): row-major vector groups, no external images or fonts.
- High: 512 × 384 RGBA with 128 px cells. Low: 256 × 192 RGBA with 64 px cells. Both are 4 × 3, row-major, frame 1 upper left; transparent padding at least 3 px high and 2 px low. Use sRGB, straight alpha, normal/source-over blend, centered (0.5, 0.5) anchor. Play once, then remove the sprite. The bloom appearance is baked to normal alpha; do not add another full-impact bloom layer by default.

The Smoke flipbook can trail it visually without suggesting a second hit.
