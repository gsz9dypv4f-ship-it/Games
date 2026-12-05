# Amber explosion

An original bright-enamel contact burst: quick pale flash, expanding amber lobes, a pressure ring, and chunky glowing ember gems. Cosmetic flipbook only; no effect trigger or game timing changes.

- [Four annotated key frames and battlefield size checks](explosion-keyframes-and-scale.jpg): normal blend on Sunny Park grass and Neon Rooftop tiles at 24, 48 and 72 CSS px. Start at 48 px for a regular hit. At 24 px the bright core carries the hit; the ring reads more clearly at larger sizes.
- [One-play preview](explosion-preview.png) (APNG): 12 frames over 644 ms. See [timing and layout metadata](fx.json) for individual frame holds.
- [Editable artwork](explosion-editable.svg): row-major vector groups, no external images or fonts.
- High: 512 × 384 RGBA with 128 px cells. Low: 256 × 192 RGBA with 64 px cells. Both are 4 × 3, row-major, frame 1 upper left; transparent padding at least 3 px high and 2 px low. Use sRGB, straight alpha, normal/source-over blend, centered (0.5, 0.5) anchor. Play once, then remove the sprite.

The Smoke flipbook can trail it visually without suggesting a second hit.
