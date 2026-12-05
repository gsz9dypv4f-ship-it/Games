# Dialog kit · Bright Toy Enamel

Art-only iPhone portrait approval targets. All full screens use 390 × 845 logical coordinates, editable SVG and 780 × 1690 PNG. No integration, deployment, game rules, account behavior or network changes. Example identity and reward data are synthetic local fixtures; no redeemable code is shown.

## Review

- [Identity: real before / new](identity-before-after.jpg): first name, rename and profile. The named fixture matches the actual capture; a separate populated favourite card and cooldown state show the conditional layout.
- [Validation: real before / new](name-validation-before-after.jpg): same one-character invalid input, message, and disabled Save.
- [Rewards and confirmation: real before / new](rewards-and-confirm-before-after.jpg): the actual local 1,200-coin, 35-gem, Gold Chest and two-card fixture, and the same 18 × Scrap Bot, 120-coin confirmation.
- [Loading and empty: real before / new](loading-and-empty-before-after.jpg): 0% opening frame and Friends with no relationships. The loading-progress, populated favourite, blocked rename, code-entry/error, coins purchase and insufficient-funds screens are **representative art states**, not claimed as captured before/after.
- [Dialog kit overview](all-dialog-states.jpg): compact gallery of the full-screen art targets. Use individual PNGs for phone-size review.

Current shots were captured from the original renderer on local fixtures by the capture pass. The scrim context in these targets reuses the approved Home design and approximate Settings/Shop chrome, not an already-built redesign. Native empty Friends and settings-code entry are shown with proposed visual emphasis; keep their underlying tab/section and existing handlers.

## Screen and state map

| Asset prefix | Existing logic | State / content |
|---|---|---|
| `name-first`, `name-validation` | `identity.ts` / openNameSheet | First name, auto append #tag; Later, Save; invalid input stays editable |
| `name-change`, `name-cooldown` | `identity.ts` | Existing name and weekly rename policy; close is available during cooldown; render live date from profile |
| `profile`, `profile-populated` | `identity.ts` / openProfile | Level, name#tag, trophies, best, wins, optional favourite card; only self gets Change name |
| `code-entry`, `code-error` | `settingsSheet.ts` / secret-code row | The existing Settings action in a focused visual area, not a separate navigation destination; show server/game validation strings inline |
| `code-redeemed` | `codeRewards.ts` | Separate transient confirmation; rewards map exactly to Granted, not a promise of other items |
| `buy-confirm`, `buy-coins`, `buy-error` | `menus.ts` / confirmBuy, purchase | Keep explicit item/quantity and in-game currency. Close/cancel returns to the item; if the shop actually rejects the request use the existing reason copy |
| `loading-start`, `loading` | Existing initial loader | Same real progress and existing gameplay tip. Don’t manufacture percentage when determinate progress is unavailable |
| `friends-empty` | `friends.ts` / buildFriendsPanel | Empty illustration sits in the existing Friends section; keep offline, unnamed and no-friends-online states distinct |

## Reusable assets

- `assets/panel-9slice.svg`, `assets/panel-header-9slice.svg`: no-label shells with inside highlight, 3px cool keyline and heavier underside. Matching @2x PNGs. Crop/inset the exact slices in `tokens.json` and stretch just the edge and middle regions; use integer device-aligned borders. Include the bottom extrusion in image bounds, not the tap content.
- `assets/button-{gold,blue,mint,pink,muted}.svg`: blank primary, secondary, ready, caution and disabled enamel surfaces; set actual label/semantics in the game. `assets/field-{base,focus,error,disabled}.svg`: independently usable field shells, likewise blank.
- `assets/icon-{id,pen,gift,check,warn,gem,coin,trophy,friends,close,copy,info,spin}.svg`: original 36 × 38 standalone artwork. Copy glyph is optional and only usable where an existing copy action is supplied. Keep card art thumbnails and currency counts separate; no linked runtime assets inside the components.
- `assets/dialog-states.svg` and `dialog-states@2x.png`: one reference swatch for default, checking, input error and disabled styling.
- `tokens.json`: compact handoff for colors, touch dimensions, slicing and motion. Cream text with cool keyline for blue titlebars; navy labels on gold/ice blue; red errors additionally have glyph and message. Reuse the approved [Fredoka variable font and licence](../home/fonts/) from Home rather than shipping a second font. SVG screen labels are outlined in Fredoka for reproducible preview; accessible group labels are retained in source. Runtime should render editable/localizable live labels, not screenshot text.

## States and behavior

- Open in about 165 ms with a small lift and opacity change. A pressed button travels down 3 px and keeps its label contrast. Close in about 130 ms. With reduced motion, use opacity only; omit shake, lift, confetti and currency flight, but apply actual reward balance updates. At loading, a static progress/tip state suffices.
- Keep the game’s existing focus management and callbacks intact. When implementing a modal, use a labelled dialog, trap focus inside while modal, restore focus to its launcher, and keep name/code field labels programmatic. Internal scroll and safe available height must keep controls reachable with the keyboard raised; keep 44 px minimum tap targets. Avoid auto-trigger: Enter that submits a code must not also Collect.
- Disable Save for empty, invalid, pending or cooldown; while checking, announce existing status politely and prevent duplicate submits. Validation has text and icon, not only a color. Never echo an actual redeemed secret code in the reward confirmation. Keep invalid, used, rate-limited and no-op reward messaging separate; preserve existing format/limits.
- Reward list may scroll when there are many rows. Any chest with no free slot continues through the existing opening sequence after Collect; a single instant chest can still skip the reward modal. Do not change what counts, prices, values, timers or rewards apply.
