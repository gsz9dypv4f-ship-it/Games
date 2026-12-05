# Chaos upgrade offers · Bright Toy Enamel

Four portrait paint-overs at a 390 × 845 CSS design size, exported at 780 × 1690. The blue/gold shell is part of the approved bright battle UI language: molded blue enamel, pale leading bevels, navy separating ink, warm cream Fredoka and an original embossed Chaos lightning crest. Rounded card rows stay distinct against the busy arena. No new game logic or UI has been implemented.

- `chaos-offer-{rare,epic,legendary,unstoppable}.{svg,png}` are complete iPhone studies. Each SVG has separately editable vector paths for chrome and outlined type, with a raster Sunny Park/approved HUD plate underneath. Use the native accessible strings in implementation; SVG text paths are reference art, not UI.
- `chaos-offer-four-states.jpg` shows all four compositions at a glance. Rare, Epic and Legendary are isolated visual stress states using real upgrades; they need not be separate flows and a real offer may mix rarity. UNSTOPPABLE shows the matched live fixture as a single prominent wild choice alongside normal ones.
- `chaos-offer-before-after.jpg` compares genuine native local UI fixtures to design proposals with matching options and remaining offer fractions. Native fixtures use actual Hud code driven locally with synthetic simulation over the stock arena plate; the “after” places the new offer on the previously approved bright HUD art. No implication that the other bright controls are deployed. Compare zooms the same y-region, keeping each pane at 390 px.

## Design tokens and live placement

| Element | Bright skin |
|---|---|
| Offer shell | Blue #65B9FF → #326BCA, navy #182D63, ice bevel #B9EBFF; cream #FFF6DD text over dark ink |
| Rare | Sky #74EAFF, royal #3293F7, dark plate #224F8C; diamond |
| Epic | Lilac #CCA1FF, violet #A775F7, dark plate #55328C; faceted pentagon |
| Legendary | Gold #FFDA60, amber #F3A64B, dark plate #724317; star |
| UNSTOPPABLE | Pink #FF98D2 → #FB4B9D, dark plum #681E50, gold bolt and perimeter; keep full wording |
| Countdown | Dark well #112C62; static guide; time fill mint #E5FFB1 → #80E76C (wild: #FFFAB3 → #FFAF55) |

The current offer is just above the existing hand tray; keep that anchor, do not relocate the hand or any HUD button. The proposal shows x10–380, bottom near y684 and 10 px side margin. Current local fixture geometry: x8–382, y457–688. The treatment grows upward to y421 for readable names and the embossed header without moving the lower tray. Keep option order and individual **whole button** hit regions; about 110 × 173 CSS px per mockup. Leave safe-area padding owned by the existing pager/HUD. Maintain the lower gap for pointer isolation. Do not turn the decorative labels, icons, flare or countdown into clickable controls.

At 390 px, use headline 26 px Fredoka 700, second line 15/650, option name 15/700 over up to two lines, rarity text 10–12/700 with bold white on the dark tier plate, card name 11–12/650 and normal descriptions about 12/550. Body is dark navy on light panels. Longer dynamic strings should wrap; do not clip, add new abbreviations to game effect copy, or shrink the touch target. The visual spell/effect icons are unchanged from the native `chaosIcons.ts`, restyled only by their lenticular wells. Character thumbnail source is the existing card art. Use rarity text plus glyph, not just color. Existing button accessible names should keep tier, upgrade, target and effect.

## Component dimensions and 9-slice

All assets under `assets/` are SVG masters plus transparent 2× PNGs. Units below are **CSS px**, not raster px. At 2× multiply cuts by two. Each corner/shadow retains its native radius; scale stretch zones, not the entire skin indiscriminately. These are art guides, not prescribed code.

| Asset | CSS box | Insets top/right/bottom/left |
|---|---|---|
| `offer-shell`, `offer-shell-unstoppable` | 370×264 | 52 / 24 / 35 / 24; pin header and timer separately so bands remain fixed |
| `choice-{tier}` | 110×177 | 25 / 17 / 20 / 17; for wild, retain top-right bolt with the same fixed corner |
| `tier-{tier}` | 100×23 | Do not 9-slice unless needed; keep glyph within first 18 px and live label centered after glyph |
| `icon-well-{tier}` | 42×44 | Do not stretch; put existing effect SVG in center, ~24–26 px |
| `header-chaos-crest` | 43×45 | No scaling beyond aspect-preserving |
| `offer-timer-track` | 328×12 | 5 / 7 / 5 / 7; clip a separate fill to the existing fraction |

## Motion and accessibility

At most a short single gloss sweep and slight rim expansion when an UNSTOPPABLE appears. Leave the battle field still, avoid strobing, repeated flashes or whole-screen glow. Render the settled frame immediately when reduced motion is enabled. Existing semantic offer/pick messages stay live; a short static visible tier callout is enough. Press moves the lacquer face down 1–2 px visually, not its hit rectangle; use a separate strong keyboard outline. The 8-second timing is game-owned. Reuse the original fraction and any countdown announcements, do not animate extra fake time or remove the semantic choice cues when at zero.

No imports, game rules, game sources, commits, deployments, or live screen changes are included in this folder.
