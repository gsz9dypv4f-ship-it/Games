# Death Poof · Bright Toy Enamel

Original friendly ivory/lilac, scalloped pop. A warm-gold star and later mint flick catch the eye; split lobes vanish quickly, with no grey soot or persistent plume. It is a brief removal cue, not warm deploy dust.

- death-poof-atlas.png: twelve straight RGBA frames, 512 × 384, 4 columns × 3 rows, 128 px cells, transparent padding. death-poof-atlas-low.png uses the same ordering at 64 px per cell.
- death-poof-preview.png is an APNG with one play, no repeating. death-poof-keyframes.jpg checks 24/40/72 px over grass and shaded tiles. fx.json lists per-frame timing, anchor and TTL.
- Center anchor (0.5, 0.5) on the retiring unit, nominal 56 CSS px square with ~40 px visible at bloom. Normal straight-alpha blending, no additive wash, no loop; remove after TTL. Keep linear sampling within each padded cell. With reduced motion, hold first readable frame briefly and fade opacity only. Never cover the team HUD or health tags.

Art-only; no runtime implementation.
