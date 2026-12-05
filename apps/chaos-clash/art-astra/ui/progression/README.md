# Shop & Trophy Road · Bright Toy Enamel

**Approval art only.** No game logic, economy, purchases, player data, callbacks, routes or integration change.

- [Shop before/after](shop-before-after.jpg) · [Portrait](shop-target.png) · [Editable SVG](shop-target.svg)
- [Trophy Road before/after](trophy-road-before-after.jpg) · [Portrait](trophy-road-target.png) · [Editable SVG](trophy-road-target.svg)
- [Shop below the fold](shop-continued.png) · [Editable SVG](shop-continued.svg): existing chests, three coin bundles and the in-game-only currency notice.
- [Blank art kit](assets/progression-sprites.svg): editable enamel substrates, coin/chest art and reward marks. The small WebPs show existing card art; the Neon still is from the approved Chaos Clash arena target rather than unrelated stock.

All targets are 390 × 845 CSS px at 2× export (780 × 1,690). The native game captures are 396 × 858 at the identical 9:19.5 ratio, scaled equally in the comparison. Captured in the current game with a local test profile (580 trophies, 3,800 coins, 95 gems); no purchase or claim was made. Prices, cards and shown progression states match that snapshot; timers and inventory come from the game at runtime.

## Implementation handoff

| Existing surface | Keep live; apply the art |
|---|---|
| `buildShop`: free gift, card offers | Keep whole tiles tappable, with separate, labeled Card Info targets. Retain rarity, quantity, card progress, sold/claimed and confirmation flows. Mint means Free; brass carries a price and an explicit coin/gem mark. |
| `buildShop`: special, chests, coins | One brushed-brass feature; retain timers and all three app-currency denominations. The header and navigation stay sticky, the body scrolls, and the no-real-money notice remains readable. No urgency effect, new pricing, or purchase flow. |
| `openRoad` / `buildRoad` | Full-screen scroll, highest milestone first, auto-position to player, separate accessible close control. Existing milestones stay in order; representative rows in the crop include next, locked, claimable and an arena with its existing card strip. The trophy summary is presentation of the existing trophy counts, not a new reward. |
| Arena reward | Use the matching arena illustration as a quiet header well; keep all original reward cards in a horizontal strip. World color stays inside the inset, with a dark readability scrim under the cream text. |

Use the approved Bright Toy Enamel Gradients: `#3694E8` to `#2369C7` casing, `#182D63` keyline, `#FFF4D7` text, `#FFE16F` gold and `#85F2AD` mint. Use the same shared Fredoka from the Home handoff; the editable SVG embeds that one unmodified SIL OFL font for visual review. [Font license](assets/OFL-Fredoka.txt). Don't load separate copies in the game.

Use each interactive card/row as its existing action target; give Claim, price, Info and close a 44 × 44 CSS px effective hit rectangle. Locks, Claim, Claimed and Sold need a visible word or mark as well as color. Purchase confirmation remains required; the currency is earned by playing. Retain safe areas, browser zoom and existing keyboard flow. A single optional 120 ms press-depth transform and one short claim cue are sufficient; suppress motion under reduced-motion. Avoid an additional WebGL scene or live blur. Keep the labels and icons separate so numbers never become pixels inside an asset.
