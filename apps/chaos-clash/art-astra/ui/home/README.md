# Battle Home · Bright Toy Enamel

**Approval art only.** Same component order as the navy proposal. No game code, dependencies, publication, gameplay rules or callbacks change.

- [`home-before-after.jpg`](home-before-after.jpg): current live-game capture, previous navy proposal, bright target, each at 9:19.5.
- [`home-target.png`](home-target.png): bright 780 × 1690 review, 390 × 845 logical. The editable scene is `home-target.svg`; keep it beside the diorama WebP. Review the PNG when a viewer doesn't resolve linked images or the font.
- `home-icons.svg`: original 24 × 24 icon symbols, plus 56 × 48 toy chest symbols. Icon instances use `currentColor` except where metal, wood, gem or coin material is intentional.
- `home-surfaces.svg`: editable blank blue/brass/mint buttons, four chest slot substrates, and a navigation shell. Keep labels/hitboxes live in the game, not in these exports.
- `sunny-park-diorama.webp`: independent transparent still, isolated and relit from the existing Chaos Clash Sunny Park Blender look target. The WebP is ~77 KiB. Use as a fallback where the matching live diorama is absent, never as a different arena's image.
- [`chest-ready-storyboard.svg`](chest-ready-storyboard.svg): static frames for the chest cue. No animation or scripts run from the asset.
- `fonts/Fredoka-VF.ttf`, `fonts/OFL-Fredoka.txt`: Fredoka variable display face, copied unmodified from [Google Fonts](https://github.com/google/fonts/tree/main/ofl/fredoka), SIL Open Font License. Share the file with the Battle HUD if implemented; no second font download. This folder only contains the font as a visual handoff, not a runtime import.

## Visual recipe

Blue is the toy casing, brass is the primary action, mint is “active/ready,” and cream lettering with a strong cool keyline stays high contrast on every blue surface. The palette belongs to a bright amusement park, not a dark control terminal. Everything interactive feels tangible: round shell, two-tone enamel face, fine specular edge and a heavier shaded underside. The depth comes from 2D shaping rather than glossy noise, live blur, or filling the screen with glow. The arena itself remains green/blue with existing alliance and rival colors. Its sky bed is independent artwork and can swap per arena. Keep decoration big or subtle, with no outlines over the playing art.

| Token | Value | Use |
|---|---|---|
| Bright sky / lower valley | `#3694E8` / `#2369C7` | clear blue background |
| Face / shaded face | `#64B9FF` / `#367BD8` | rounded blue utility/nav |
| Blue highlight | `#B9EBFF` | upper bevel, shine |
| Keyline / cream | `#182D63` / `#FFF4D7` | outlines and ivory labels |
| Brass / ochre depth | `#FFE16F` / `#F5A631` / `#A7632B` | main Battle button and economy cues |
| Mint | `#85F2AD` | chest ready / selected navigation |
| Friendly / rival | `#3D8BFF` / `#FF4D5E` | art team accents only |

Use Fredoka 650/700 for headings and prominent labels, or system rounded bold fallback. Allow content measurement and avoid squeezing localized labels. Preserve real, tabular counters even if they need a system fallback for aligned numbers. Main headings use roughly 2–2.5 px visible dark perimeter, smaller outlined labels about 1–1.4 px; render as vector/CSS treatment without blurring the text. A subtle solid cream or dark gold can be used where no stroke is needed.

## Component handoff

| Existing UI | Art treatment |
|---|---|
| `buildTopbar` / profile and header buttons | XP level and wallet remain live; keep separate Friends and Settings targets |
| `cc-stage`, `cc-diorama` | name plaque and themed aperture above the transparent still/live renderer |
| `cc-road` | progress, live trophy count, locked next arena, existing claimable badge |
| `cc-deckbtn`, `cc-battlebtn`, `cc-modesbtn` | quiet blue utility + oversized brass Battle + quiet blue utility in the same row |
| `cc-chests` | ready / running countdown / unlock / empty all distinguishable by label and shape, not hue alone |
| `cc-tabbar` | original 5 destinations; mint + raised shape + label for selected, retain badge and swipe behavior |

Capture profile/currency/XP/trophy values are repeated in the mock; the three populated chest states are illustrative to show all four possibilities. Don't alter default chests, timers, coins, XP, route or buttons. `3 / 4 occupied` can come from the existing chest array. Never bake counters, title, UX copy or status into source images.

## Motion and accessibility

- Battle: small static warm halo in the target. In the game, an optional ~450 ms sheen on initial arrival or keyboard focus, not an endless pulsing bloom. Press moves only the face (2 px downward, ~90 ms); activation bounds stay put. Keep icon + word as ordinary accessible label.
- A **newly ready chest** may wobble once: neutral at 0 ms, −6° around 120 ms, +4° around 235 ms, −2° at 330 ms, neutral at 460 ms. Animate the chest illustration alone around its lower center. Static READY/OPEN text, the icon and mint frame carry the state without movement. Don't rotate an entire slot, retrigger at timer ticks, or flash continuously. Respect reduced-motion and preserve keyboard/browser zoom.
- At 390 × 845 use ~18 px side gutters, 8–10 px spacing and 44 × 44 CSS px or greater targets. The header's smallest visible plates are 42 px wide and have enough gutter to provide 44 px hit regions. Sticky nav sits above the actual bottom safe-area inset; the mock's indicator is an illustration, not app chrome. For short viewports, compress the art before the controls, then allow normal content scroll.
- Keep all labels separate and semantic. Give disabled/locked/ready states text and clear focus treatment; use `aria-current` and appropriate live regions without announcing every countdown tick. Use per-theme text scrim only if the poster behind it lowers contrast. Static graphics and short transforms suffice on low-end phones: no second WebGL context, animated background blur, per-frame bloom, or motion SVG scripts.
