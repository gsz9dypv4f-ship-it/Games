# Cards · Bright Toy Enamel

Approval art only. No game code, economy, controls, saves or deployment change.

| Screen | Current → target comparison | Editable visual + portrait |
|---|---|---|
| Battle Deck (top of Cards) | [Deck comparison](deck-before-after.jpg) | [PNG](deck-target.png) / [SVG](deck-target.svg) |
| Collection (same page scrolled) | [Collection comparison](collection-before-after.jpg) | [PNG](collection-target.png) / [SVG](collection-target.svg) |
| Scrap Bot Card Info sheet | [Card Info comparison](card-info-before-after.jpg) | [PNG](card-info-target.png) / [SVG](card-info-target.svg) |

The targets are 780 × 1690 raster at 2× logical 390 × 845 (9:19.5). Actual build captures are viewed at the same ratio. The Cards page **remains one scrollable page**, not two tabs, and the model remains draggable. Images under `art/` are asset-only WebPs: card tiles use the **actual existing game portraits**; the standalone Card Info still is a warm/cool Blender render of the repo's original Scrap Bot GLB. Continue using the live spin/portrait renderer where supported; don't replace other cards' art with Scrap Bot.

## Reusable parts

- `card-frames.svg`: blank high-rim/low-shadow tile frames for all six rarity families, Orchid elixir gem, shell, nav and two copy-progress surfaces; scalable vector symbols with no printed numbers. Common ice blue / Rare honey / Epic lilac / Legendary jade / Mythic pink / God gold.
- `deck-detail-icons.svg`: original status/stats vectors. Keep live names, cost, rarity, XP, amounts, ready/max/progress and accessibility semantics in the app. Treat art-only icons as decorative when a nearby label already announces the action.
- `card-state-study.svg`: static reference for owned, ready, selected for swap and not found. Counts in this strip are examples, not fixture changes.

## Apply the approved look

Use the same Home/HUD Fredoka 650–700, cream `#FFF4D7`, navy perimeter `#182D63`, bright blues `#3694E8` / `#2369C7`, enamel edge `#B9EBFF`, brass `#FFE16F` and mint `#85F2AD`. The [UIs' approved Fredoka source](https://github.com/google/fonts/tree/main/ofl/fredoka) is SIL OFL; share one font rather than shipping separate copies. Reserve stronger sheen for primary actions and ready states. Make rarities legible but keep copy progress a separate channel. Don't use pink rarity as a substitute for the existing Orchid elixir chip.

| Existing hook | Handoff |
|---|---|
| `menus.ts` topbar, `cc-grid4 cc-deck`, `cc-avg` | Retain 8 tiles, order, visible cost/name/level and average elixir. Keep the state of each card; don't fill bars unless current copies warrant it. |
| `cc-collection`, `cc-foot` | One continuous scroll pane; preserve found cards first, then unfound cards. Dark upper tint is not required; use muted art plus a lock and original arena destination or “Not found” text. On small screens split destinations over two lines or use a summary with full accessible name. |
| `cardInfo.ts` `ci-head` / `ci-stage` | Layer cost, rarity/kind and level over a real sheet; keep skin/character lighting unchanged by the UI. Tall phones can show more of the stage; don't stretch the model. |
| `ci-desc`, `ci-stats`, `ci-mods`, `ci-found` | Dynamic stat names, values, + deltas, full Chaos descriptions and source arena stay in the scroll body. Keep all four Chaos entries; the portrait shows the top of the list with a scroll hint. Respect existing Mythic ability section and conditional rows. |
| `ci-buttons` | Same conditional Upgrade and Use behavior, always a Close action. Muted Upgrade when copies/coins are insufficient; don't disable existing tooltip/toast behavior. A scroll-safe footer can leave the buttons within reach while the sheet body scrolls independently. |
| `swapCard` | Keep Cancel and replacement prompt. Mint selected outline plus clear instruction; target row and every hit rectangle remain stable. |

At 390 logical pixels, keep four ~82 px cards with comfortable gutters and 44 px minimum hit areas (extend the visually smaller close chip into its padding). Allow legitimate vertical scroll above sticky nav and iOS safe-area. Labels remain HTML/proper pressable DOM; allow 2-line localized titles without overlaying the portrait. Prefer 12–14 px secondary text with solid color; around 10–11 px is acceptable only for compact replicated data with accessible names.

For reduced motion, stop decorative shine/wiggle, retain stable outlines and let the rotating preview remain manually controllable. Otherwise, a single 350 ms mint tick when a threshold is reached, ~120 ms press dip for the face alone, and brief deterministic upgrade success overlay are enough. Do not add infinite shimmer or alter the existing animation's gameplay behavior. The static target follows the actual mobile fixture; the art proofs and textures introduce no runtime imports.
