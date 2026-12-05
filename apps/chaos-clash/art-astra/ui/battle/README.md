# Battle HUD • field hardware (dark V1)

For the new palette, see [bright V2](BRIGHT-STYLE.md) and the [three-way comparison](battle-current-dark-bright.png).

[Portrait mockup](battle-sunny-park.jpg) · 864 × 1872 (9:19.5) · [Current vs. proposed](battle-before-after.jpg)

The battle HUD is a thin instrument case around the arena, not an opaque overlay over it: chamfered navy metal, a warm ivory readout, and small brass seams. It uses the same home-screen visual vocabulary. Mint is reserved for resource availability and selected cards; blue and red still identify the teams. Dark edging and warm text keep short numbers legible against grass, shade and bright effects. The backdrop is the running Sunny Park battle canvas (local build, 396 × 858 CSS pixels and 2× screen capture), not a zoomed-in Blender export. The tray begins at the live measured 702.8 CSS px (18.7% total lower inset), and tower anchors use the measured live tag centres. The example hand has five elixir and deliberately shows selected, normal and unaffordable states. The demo card crops come from the repo's own concept art; the game should retain its rendered portraits and live card IDs.

## Positions and states

- **Upper left:** opponent crest, name, trophy stat and level; reserve the existing upgrade row when populated. **Upper right:** clock and its settings control, with numerals aligned independently of the label. Time, score, names and HP are not baked into the component skins.
- **River edge:** two compact crown indicators, red above the river and blue below. They leave the bridges clear and use a distinct crown silhouette, not color alone.
- **Tower health:** keep the existing world projection in hud.ts: enemy tags above tower tops, ally tags below their footprints, main towers displaying level alone until damaged. The dark track stays full width; clip the colored fill to live HP and update HP as text. Keep these overlays pointer-transparent.
- **Bottom:** four unchanged card slots, current cost at bottom center, Next and emotes in their own left column, and ten pips plus a live current count. Keep the measured tray inset and card right-column flex so it reflows at narrow widths; respect Safari safe areas and use at least 44 CSS px target boxes for utility controls (their art can be smaller).
- **Interaction:** mint rim and top notch indicate selected; gray/muted art and cost indicate unaffordable without hiding the value; the empty frame remains when a card is cycling. Keep existing drag/tap behavior, selected/disabled semantics, high-contrast button focus, and reduced-motion settings.

## Hand-off assets

All files under **assets/** are self-contained transparent SVG with viewBoxes and no external fonts, links, animation, JavaScript, or hash-addressed dependencies. Keep labels as live HTML text. For this reference, use Open Sans Extra Bold/Condensed Bold with a system sans fallback, tabular numerals where supported, ivory #FFF1D5, muted ink #B1C5D5, navy shell #19283A, brass #F4BD64, elixir #68EABD, and team blue/red #3D8BFF / #FF4D5E.

| Use | Asset and note |
|---|---|
| Tray and next station | hand-tray.svg, next-slot.svg; decorative only, no screenshots need to ship |
| Card states | card-default, selected, legendary, unaffordable and empty; portrait safe aperture in the 80 × 94 viewBox: x10–70, y13–69 |
| Energy | elixir-cost and muted cost, track and two reusable segment states; overlay number as text |
| Score and health | score-red/blue.svg, icon-crown.svg, team-level chips and HP fills, shared HP track |
| Top and utility | Opponent and timer plates, shared utility button, and simple trophy, settings, emote and bolt icons |

No game code changes are made here. The composition is a visual target and not a working build.
