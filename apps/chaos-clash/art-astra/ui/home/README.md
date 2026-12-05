# Battle home · Field Terminal

**Look target only.** No runtime edits or dependencies. The release site and game state are unchanged.

- [`home-before-after.jpg`](home-before-after.jpg): real Sunny Park home capture beside this look target.
- `home-target.png`: review image, 780 × 1690 (390 × 845 logical, portrait 9:19.5).
- `home-target.svg`: editable visual composition. Keep it beside the WebP to view the assembled vector mock.
- `home-icons.svg`: 24 × 24 original icon symbols; the three chest symbols use 56 × 48. Icons draw with `currentColor` except where resource or chest material is intentional. Use real adjacent labels and hide decorative icon instances from assistive tech.
- `home-surfaces.svg`: blank pieces for the hero aperture, brass primary button, utility buttons and four chest states. These are substrates, **not** buttons or labels; reuse as scalable vectors or reproduce with CSS clipped corners / nine-slicing. Keep heavy bevel restricted to the main Battle button.
- `sunny-park-diorama.webp`: transparent still from the Chaos Clash Blender look-target source, relit and isolated on a toy plinth for this home screen. No labels or UI in the image. The WebP is about 77 KiB; use only as a still where the app does not use the live diorama. Do not substitute the Sunny still for a different arena.

## Visual direction

The old home page gives equal visual weight to the wallpaper, wallet, nav and side buttons. This direction quiets the room around the toy arena: a dark, low-chroma frame organizes the art, brass marks the one unambiguous primary action, and teal marks progress, active navigation and a ready chest. The little cut corners, rivets and mirrored angular insignia make it feel like a controller built for Chaos Clash, not a generic fantasy shop. Original team blue and red belong to the arena itself. The live towers, palms, scaled paths, canal and trim remain primarily bright and warm; the low-contrast grid is decoration, never painted onto the board.

| Token | Value | Use |
|---|---|---|
| Canvas | `#101827` | outer background and phone inset |
| Armor | `#19283A` | panel body |
| Raised armor | `#203249` | utility controls / enclosing tray |
| Structural outline | `#465A70` | quiet boundaries; not a text color |
| Ivory ink | `#FFF1D5` | headings, amounts, live labels |
| Muted ink | `#B1C5D5` | metadata on dark surfaces |
| Primary brass | `#F4BD64` / `#9C6432` | primary button face / depth, economy accents |
| Ready/selected teal | `#68EABD` / `#15776F` | active state and overflow-safe progress |
| Team accents | `#3D8BFF` / `#FF4D5E` | alliance / rival on arena art only |

Use Open Sans ExtraBold or a similarly clear system bold for display, Open Sans/System UI for live labels. Use tabular numerals for wallet, XP, trophies and countdowns. This design does not add a bundled font. Example contrast (unblended): ivory on armor ≈ 13.4:1, muted ink on armor ≈ 8.4:1, and dark `#2A2630` on brass ≈ 8.7:1. Keep minor engravings and blueprint lines below text contrast intentionally.

## Map to the existing screen

Preserve the controls, callbacks, real text, and behavior in `src/ui/menus.ts`.

| Existing element | Look target |
|---|---|
| `buildTopbar` level, XP, coins and gems | unified profile/XP and wallet strip; level numeral remains, no static currency image |
| `cc-profile`, `cc-bhead-btns` | profile plate plus independent Friends and Settings controls |
| `cc-stage`, `cc-diorama` | arena title and aperture; live 3D or neutral still below text; center art, don't bake bezel into artwork |
| `cc-road` | trophy plaque; 6 badge marks currently claimable rewards, progress and next arena remain live |
| `cc-deckbtn`, `cc-battlebtn`, `cc-modesbtn` | one 3-part action row; Deck can use real first card art or the emblem |
| `cc-chests` | one tray, four labeled slots. Open / countdown / unlock / empty; do not rely on color or change chest mechanics |
| `cc-tabbar` | same 5 destinations with every tab named and a notch + teal emphasis for the active tab; preserve existing badges/swipe |

The reference capture shows empty chests; the target fills three with illustrative states to prove all four can coexist. “3 / 4 occupied” can be derived from the actual chest array or omitted until the tray needs it. The top crest and `ARENA 01` suit the present location; avoid painting profile strings, arena numbers, status or wallet amounts into textures.

## Phone/browser handoff

- At a nominal 390 × 845 logical canvas: use 18 px side gutters, 8–10 px control gaps, 44 × 44 px **minimum interactive areas** (the two smallest top plates are visually 42, with hit regions extending into their gutters), and sticky bottom nav about 65 px plus actual safe area. The central brass action is about 205 × 75 px.
- Use real safe-area CSS for top/sides/bottom; the decorative first/last 30–40 px are layout breathing room, not an instruction to reserve this plus safe-area space. The grey home-indicator mark in the mock is contextual and **must not** be rendered in the game. Browser zoom stays enabled.
- At short viewports, compress the arena image height before shortening the controls; scroll the main stack if needed while the nav stays reachable. At 320 px widths, stack wallet metadata or reduce horizontal padding before truncating localized copy. At desktop widths, center the hand-sized interface rather than stretching the portrait.
- Keep main/utility live labels bold and readable. For keyboard use, show a distinct ivory or teal focus ring beyond the edges (2 px minimum), respect reduced-motion preferences, and communicate pressed/disabled/ready states with semantics + text + shape.
- Border masks, grids, and low-gloss outlines can all be 2D. Keep the already shared renderer path for the animated live diorama; don't add a second WebGL context. Use the transparent still only as an optional lightweight fallback, separately from UI and profile data. Avoid per-frame blur, animated noise and rasterizing any type.
