# Ice impact | Bright Toy Enamel FX

A single clear strike: a short central crystal glint, a broad white/cyan shock ring and a handful of chunky ice shards that fan outward before disappearing. The cyan shell has dark blue facet edges so the shape reads on bright grass without relying on bloom, and the one brief glint stays inside the sprite. Nothing flashes across the screen.

- **atlas.png**: 512 × 384 straight RGBA. Twelve 128 × 128 cells, four columns and three rows, left-to-right then top-to-bottom.
- **atlas-low.png**: 256 × 192, same layout, 64 × 64 cells.
- **preview.png**: a transparent 128 px APNG, twelve frames, single playback. Reopen to replay.
- **contact-sheet.png**: four key frames and 24, 40 and 72 CSS px readability checks against illustrative grass and dark tiles. Tiles are not in the sprites.
- **fx.json**: variable holds totaling 675 ms, no repeat, normalized center pivot (0.5, 0.5).

Recommended display around 48 CSS px. Brightness comes from white crystal faces and the ring, not additive blending: use normal/source-over with straight alpha. Advance using the ordered hold times; remove the transient when the final hold elapses. The last frame is transparent. Avoid a simultaneous full-screen flash or large duplicate shockwave. Reduced-motion preview can hold frame 3 briefly then fade. No game timing, event or artwork hookup is included.
