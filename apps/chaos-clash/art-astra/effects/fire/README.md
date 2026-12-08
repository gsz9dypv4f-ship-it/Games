# Flame | Bright Toy Enamel FX

A compact looping flame with up to three large enamel tongues, a yellow-cream core, orange edges, a magenta ember rim and a few soft warm motes. The base stays in place through the cycle; tongue sway and scale are continuous across the last-to-first boundary. Keep it local to the affected unit or small ground mark. It is not an explosion, damage flash or screen overlay.

- **atlas.png**: 512 × 384 straight RGBA. Twelve 128 × 128 cells, four columns and three rows, left-to-right then top-to-bottom.
- **atlas-low.png**: 256 × 192; same 12-frame layout and content, 64 × 64 cells for small effects or lower quality.
- **preview.png**: a transparent 128 px APNG, twelve frames, infinite loop.
- **contact-sheet.png**: four key frames and visual readability at 24, 40 and 72 CSS px on illustrative grass and dark tiles; tiles are not baked into the assets.
- **fx.json**: duration 74 ms per frame, 888 ms cycle, loop enabled, normalized center pivot (0.5, 0.5).

Recommended display around 40 CSS px; use 24 px only as a secondary marker. Blend normal/source-over with straight alpha, not additive; pale core, vibrant silhouette and bounded transparency already carry intensity. Sample the selected cell only, with clamp/inset if the runtime texture filtering would bleed between cells. Do not add a full-screen flash or run a second glow layer. Stop emission when the corresponding existing effect clears. Reduced-motion preview may use frame 4 as a still. Gameplay event hooks are unchanged.
