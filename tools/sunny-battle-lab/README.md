# Sunny Park battle lab (non-shipping)

A local, 2D controls-and-framing experiment. It uses the unmodified Chaos Clash sim, roster, assets and bot on source baseline `743db58`. It is not registered as a workspace, game route, production build, deploy job or service worker. No online, save, reward or profile hooks. No physical field-size or modifier-policy changes. The ordinary sim's current offers are shown only to reserve UI room; the original C.H.A.O.S. main-mode behavior is separate work.

## Run
From a full repository checkout with dependencies installed, run:

    npx vite --config tools/sunny-battle-lab/vite.config.ts --port 44228
    node --test tools/sunny-battle-lab/geometry.test.mjs
    npx vite build --config tools/sunny-battle-lab/vite.config.ts

Open localhost:44228. Tap a hand card, then place it, or drag/drop it. Desktop keyboard: 1–4, arrows, Enter, Escape. Tap/drag call `Simulation.canPlay` before sending a local command; empty or illegal drops don't charge elixir. The display warp and inverse share the same interpolation anchors. Four cards, next card, repeatable local bot, six towers, bridge positions, Titan/Rex, existing offers and Titan Snap use the real sim. Rendered pieces are intentionally schematic; no new unit or tower art ships.

## Sources and measurements

- [Clash Royale App Store listing (Supercell)](https://apps.apple.com/gb/app/clash-royale/id1053012308) and [publisher gameplay still](https://is1-ssl.mzstatic.com/image/thumb/PurpleSource221/v4/e9/ac/71/e9ac713c-596f-3fef-bc78-82bca9e31b80/CR_enUS_FullGameplay_V1_SS2_iOS_6.9_1320X2868.jpg/1320x2868bb.jpg): portrait store art in official app metadata 17.456.261206. The image crops away HUD and side edges. Manually marked approximate bridge centers x=12.2% and 87.5%, river center y=48.0% of image, with selected canvas boundaries at y=46/606 in the rescaled 710px still. Crop-relative markers are hypotheses for the lab, not measurements of the actual full live Clash Royale viewport.
- [Original March C.H.A.O.S. official gameplay](https://www.youtube.com/watch?v=_XuacTuFjEY) and [March release notes](https://supercell.com/en/games/clashroyale/blog/release-notes/march-update-2026/): mode context, not December Legendary Draft. [2016 publisher launch capture hosted by 4Gamer](https://www.4gamer.net/games/333/G033329/20160302082/screenshot.html) is dated HUD context only (no modern claims and no imported media).
- Exact current field is 29×52, river y=25–27, bridges x=5.8/23.2, side tower y=10.2/41.8 and king tower y=4.75/47.25. On the 390×845 Chromium touch baseline, far/near corner y=21.3%/80.9%, bridges x=21.9%/78.1%, river center y=48.2%, king feet y=25.8%/74.4%, hand bounds x=17.2%–96.4%, y=84.3%–95.1%. At 1366×768 in the centered play column, bridges x=40.8%/59.2%, river center y=47.1%, king feet y=19.5%/80.9%, hand x=38.0%–65.8%, y=82.7%–94.7%. Coordinate methods: read-only current debug `screenOf(x,y)` projection and hand bounding rect after opening a normal Sunny Park bot match.
- The lab occupies more of the vertical space and widens visual lanes without changing a single simulation coordinate. The imported store crop is held out of the deliverable; all card images resolve from the existing repo, no copied reference artwork. No field-travel, balance or protocol conclusions can be drawn from the 2D warp.

## Before any production geometry change

Capture a modern full viewport reference on a comparable phone; compare playfield, hand, tower positions and timing behind each King. Refit the actual perspective camera, confirm safe areas and input raycasts in both orientations, preserve mirrored deployment pockets, tower exclusion, both bridges, hover/drag and spell world mapping. Then measure play/target timing and separation, run signed online/replay and 2v2 checks, and meet all card/GOD balance gates before replay/protocol and release decisions.

## Browser verification

With the local dev server running and Playwright Chromium + WebKit installed:

    node tools/sunny-battle-lab/browser-check.cjs

Verified in Chromium 1366×768 and WebKit 390×845: 6 towers, original card art, four-card cycle, next-card preview, tap/click placement, rejected enemy-side and river troop drops, desktop drag placement, non-overlapping hand/controls and no page errors. The WebKit viewport was emulated; not a physical device. Captures use private build assets only. At 390×845 the prototype visual bridge centers are x=14.1%/85.6%, river thickness 3.9% of viewport height, and king feet at y=18.5%/79.3%. Against baseline that is about 27% wider between bridge centers and 25% greater separation between King feet; neither changes the simulation space.
