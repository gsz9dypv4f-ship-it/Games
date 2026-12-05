# Ice impact | Bright Toy Enamel FX

One continuous burst: a white-cyan impact glint and broad cold halo, moving blue and white wave rims, and chunky ice chips that fan outward and briefly catch the light. The gleaming core appears once, stays local to the spell footprint and fades to transparent.

- **atlas.png**: 512 × 384 straight RGBA. Twelve 128 × 128 cells, four columns and three rows, left-to-right then top-to-bottom.
- **atlas-low.png**: 256 × 192, same timing and layout with 64 × 64 cells.
- **preview.png**: transparent 128 px APNG, twelve frames, one playback.
- **contact-sheet.png**: four keyframes and 24, 40, 72 and 128 CSS px readability on representative grass and dark tile.
- **fx.json**: variable holds totaling 675 ms, no repeat, center pivot (0.5, 0.5), zero-based peak preview frame 4.

**Use 128 CSS px for the spell's single burst.** At that size on the same 390 × 845 Sunny Park fixture, the revised target is visibly **100 × 96 px** versus **94 × 82 px** stock, using the same max-per-channel sRGB difference ≥12/255 threshold. Keep its in-game placement and range unchanged. The 24/40 px views are marker-scale readability checks, not the spell.

Blend normal/source-over, straight alpha. One composite atlas tile supplies all art layers; don't add a global flash or duplicate shockwave. Remove the transient when the final transparent hold elapses. Optional reduced-motion fallback: hold the drawn white-blue burst on frame 5 and fade it without motion. No game timing or event code is included.
