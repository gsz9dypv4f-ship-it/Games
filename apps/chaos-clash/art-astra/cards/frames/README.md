# Toy Enamel rarity frames

Five original transparent 4:5 portrait overlays. Each SVG is an editable vector master and has an identical 480 × 600 RGBA PNG export. There is no lettering, hero art, cost plate, name line, level, selection state, or lock baked into a frame. The native UI owns those.

| File basename | Color cue | Secondary shape cue |
|---|---|---|
| `common` | Sky to royal blue, #84DFFF / #204FAD | Round rivet |
| `rare` | Electric aqua to ocean blue, #6EFFFF / #00539A | Down chevron and paired side notches |
| `epic` | Orchid / grape, #F2ACFF / #5834AE | Faceted kite and offset corner facets |
| `legendary` | Honey-gold / amber, #FFE682 / #B96927 | Three-point crown and two wing accents |
| `mythic` | Prismatic rose / magenta, #FFB3EC / #6B3BB4, aqua inset #82FBF0 | Four-ray spark and long side facets |

These are proposed portrait frame colors, based on the approved Bright Toy Enamel battle art. They are **not** source-of-truth rarity flags or palette edits for the live game's existing text badges. Do not remap card rarity values to colors.

## Placement and readability

- Outer art edge is about x11–469 and y11–589, with a 460 px rounded silhouette. The geometric transparent aperture is x40–440 and y42–558. Strokes follow the physical lip, so keep hero faces, eyes and key silhouettes inside x54–426 and y58–537.
- Fill the portrait underneath, clipped to the same rounded silhouette if the image otherwise reaches exterior transparent corners. Render the frame over the art; render controlled UI labels over both. Avoid resampling the frame and art independently at fractional offsets.
- Frame uses dark marine ink against bright casing and a dark inner separator; it can sit on pale armor without washing out or obscuring most of the hero. The rare and common shades intentionally share the approved blue UI family; the aqua shell, notch/chevron versus rivet and native text label are complementary cues.
- At 70 px wide the footer ornaments are supplementary, not a substitute for an accessible rarity label. Preserve the explicit game label in collections/card details and expose it to screen readers in compact uses. If needed give overlaid cost or names an opaque backdrop from the UI. Contrast for that text depends on the final UI state and was not specified by this art.
- The `chips/*-70.png` copies are native 70 × 88 RGBA size checks, not simulated 70 px assets enlarged to look better. `rarity-frame-and-70px-proof.png` repeats one existing character portrait to make palette/shape comparisons fair and shows the true chips plus grayscale. The character portrait and captions occur only on the proof sheet.

No live animations, custom fonts, filters, external image assets, game code, or deployments are part of this package.
