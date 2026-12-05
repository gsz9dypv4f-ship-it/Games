# Rewards · The Reward Workshop

A bright toy reveal, not a full-screen dark veil. The springy brass chest takes center stage for opening; then the card, rarity tag and copy count take over. An opaque blue backdrop keeps underlying navigation and stray notifications out of the reward moment. Original goldwork and latch are ours; no outside game assets.

## Review sheets

| Cut | Before and after | Editable target | View-only PNG |
| --- | --- | --- | --- |
| Gold Chest, ready | [Comparison](chest-opening-before-after.jpg) | [SVG](chest-opening-target.svg) | [PNG](chest-opening-target.png) |
| Mushroom Mob, Common ×9 | [Comparison](card-reveal-before-after.jpg) | [SVG](card-reveal-target.svg) | [PNG](card-reveal-target.png) |
| Chest reward summary | [Comparison](rewards-summary-before-after.jpg) | [SVG](rewards-summary-target.svg) | [PNG](rewards-summary-target.png) |
| Legendary example (not the same draw) | — | [SVG](legendary-reveal-target.svg) | [PNG](legendary-reveal-target.png) |
| Chest already open, glow keyframe | — | [SVG](chest-opened-keyframe.svg) | [PNG](chest-opened-keyframe.png) |

The first three comparisons use the same synthetic local Gold Chest fixture as the running game, not a production account. Actual sample order: 421 coins, 5 gems, Mushroom Mob ×9 (Common, 4 remaining), Tar Pit ×9, Sewer Rats ×10, Ninja Frog ×5 and Freeze Pulse ×3. Yeti is a separate Legendary art example using the approved original render, not a drop from this fixture. Use actual data and never hard-code the example count, odds, name or unlocked badge. Stock game card JPG pixels were used inside the matched mockups to isolate the UI change; replace them with the final art library at implementation.

The portable, editable 390×845 (9:19.5) SVG plates include text converted to outlines so the chosen look is visible on any machine. Raster plates are 780×1690. UI implementation should use live Fredoka, the shared OFL typeface from the Home art handoff, weight 700 headings and 600 display labels; use semibold non-stroked text for smaller role/status labels. #17376F outline, #55C5FC sky, #FFF8DD ivory, #FFD23F action gold. Group motion around the chest's feet; do not scale the modal itself.

## Pieces and states

- **assets/rewards-stage-{opening,reveal}.svg:** clean backgrounds without labels or controls. Use static vector paths; animate only opacity of a localized highlight, not the entire field.
- **assets/chest-{wooden,silver,gold,legendary,chaos}-{closed,open}.svg:** original reusable standalone sprites on the same 300×210 canvas. Keep ground contact x=152, y=193; crop consistently. Open is a single structural keyframe, not an animated asset. Use equivalent official 3D chest asset if/when implemented.
- **assets/reveal-frame-{common,rare,epic,legendary,mythic,god}.svg:** standalone blank frames with separate inner window and name bar. Different jewel pip counts, plus the live rarity word, make colour nonessential. Match exact game rarity and preserve stock card orientation.
- **assets/reward-action-gold.svg**, **reward-gold.svg**, **reward-gem.svg:** blank gold button surface and currency icons, independent of example quantities. **cyber-yeti-card-preview.webp** is a transparent art sample, not a replacement for the game's card-art data.

## Interaction, motion and accessibility

| State | Keep from the game | Motion targets | Reduced motion |
| --- | --- | --- | --- |
| Ready | Gold Chest name, Open | Drop in 260 ms once, settle with 1.02× squash and 110 ms return. One quiet four-point glint every 2.5 s; optional 2° wobble. Bottom control always active. | Render closed and ready immediately; no wobble/glint. |
| Opening | Starts only after open input, one event | Compress 90 ms, swing/replace lid over next 170 ms, soft warm glow at 260 ms. Continue at ~350 ms. Draw at most 12 static baked sparkle sprites; no full-screen white flash. | Show opened chest and first reward instantly. |
| Individual | Coins → gems → card stacks; preserve order/count/New | Card enters 12 px / 0.98× to 1× over 150 ms. Quantity and rarity stable from the first readable pose. Legendary lift uses soft glow, no repeated flashes. Next advances once. | Static reward and Next; no delays for animation. |
| Summary | You got, all rewards and Done; preserve card info | One 120 ms group fade max; no stagger needed. | Static list exactly equivalent. |

Preserve focus in the modal and announce each reward and count as text. Put Open chest, Next reward, See rewards or Done on a 44 px plus real control, with a visible focus/pressed offset of 3 px. The screen can keep the existing tap affordance, but may not consume both a button click and a background click. Keep viewport safe areas; make summary vertically scroll when there are more chips/rows or large text, with Done reachable. Tap to continue is decorative if the main control already announces it. No animated runtime dependency or game logic is included in the art PR.
