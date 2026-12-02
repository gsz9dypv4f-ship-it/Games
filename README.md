# Games & Scenes

A home for small browser projects. Everything here runs in a normal web browser (phone or laptop) and is published automatically to GitHub Pages.

| # | Project | Link |
|---|---------|------|
| 01 | **Room Scan**: walk around a 3D scan of a room | https://gsz9dypv4f-ship-it.github.io/Games/room/ |
| 02 | **Chaos Clash**: bright, chunky lane battles vs a bot | https://gsz9dypv4f-ship-it.github.io/Games/chaos-clash/ |

Landing page listing all projects: https://gsz9dypv4f-ship-it.github.io/Games/

---

## Chaos Clash (Step 2: economy & progression)

An original lane-battle game. Destroy the enemy's towers across the river; every 45 seconds you pick a **chaos upgrade** that changes one of your cards for the rest of the match.

**How to play**
1. Drag a card from the bottom onto your (blue) half of the arena. Your half lights up green, the places you can't use go red, and a see-through copy of the unit shows where it will land. Drag a troop into the enemy half, the river or onto a tower and it **snaps** to the nearest spot it's allowed on (and lands there); spells can go anywhere; dropping it back on your hand cancels. You can also tap a card, then tap the arena.
2. Cards cost **elixir** (the pink bar). It refills over time, twice as fast in the last minute ("Double elixir!").
3. Knock down the red **main tower** to win instantly. Otherwise whoever earned more **crowns** (towers destroyed) when the 3:00 clock runs out wins. If it's tied, there's 1 minute of overtime where the first tower destroyed wins.

**Menu (tab bar at the bottom: tap or swipe):**
- Top bar: your level, coins and gems (earned from chests, the shop's free gift, the trophy road, quests and achievements).
- *Battle*: your name and trophies, a 3D model of the current arena, the trophy road to the next arena, and the big **Battle** button. The card on its left opens your deck; **Modes** on its right lists Battle vs Bot, 1v1 Friends (online) and what's coming (2v2, Ranked). There's no difficulty to pick: the bot is matched to your arena (see *Bots* below).
- *Cards*: your 8-card deck (2 rows of 4, average elixir underneath) and the rest of the collection. Tap any card (also in the shop's deals via the little *i*, and in chest rewards) for its **info page**: the 3D model turning (drag to spin it), stats now and at the next level, what it targets, its 3 chaos upgrades, the Mythic ability, where it's found and the Upgrade button. Press **Use**, then tap the deck card to swap out. Cards you can upgrade show a green arrow; upgrades cost copies and coins.
- *Shop*: a free gift, daily card deals, chests and coin bundles (coins and gems only, no real money). *Friends*: 1v1 Friends rooms (create a room, share the code or invite link, play online). *Quests*: daily quests and achievements.
- The gear button opens *Settings*: your name#tag, sound, volume, music, music volume, graphics (Auto / Low / High), units (Detailed scanned models / Classic), emotes, the save code and secret codes.
- **Your name (name#tag):** no login. On first launch (existing players once) you pick a name, 3–16 letters/numbers; the server adds a 4-digit tag, e.g. *Milo#4821*, so names don't have to be unique. Rude names and names that pretend to be staff or the game are refused (`packages/chaos-core/src/names.ts`; the banned words are stored only as hashes). After the first pick (plus one quick fix) the name can change once a week. Your device keeps a random player id and secret key inside the save, so the **save code moves your name#tag** to another device. Tap your name on the Battle tab for your profile: trophies, best, level, favourite card, wins.
- **Friends (Friends tab):** add friends by name#tag; they get a request (badge on the Friends tab) to accept or decline. The list shows who is *Online*, *In battle* or *Offline*, plus requests you've sent. Tap a friend for their profile with **Invite 1v1 / Invite 2v2**, **Remove** and **Block** (a blocked player can't send you requests or invites). The swords button next to an online friend makes a room and invites them: they get a popup with **Join**. Room codes and invite links still work as before.
- **2v2 online (Friends tab → 2v2, or Game Modes):** a room for up to 4 players. Seats 1 + 3 are one team, 2 + 4 the other; each player has their own deck and elixir, each team shares one set of towers, and you can deploy anywhere on your team's half (snapping still works). The host shares the code or taps **Invite friends** (as a teammate or an opponent) and presses **Start** whenever they like: empty seats are played by bots made to match the players' trophies (so "me + friend vs 2 bots", "me + bot vs 2 friends" and "3 friends + 1 bot" all work). The room runs the bots itself, so everyone sees the same moves. Your teammate's units and card name plates are teal; the emote tray has quick team pings (*Go left! / Go right! / Defend! / Push!*) that only your teammate sees. If a player leaves or loses connection, a bot takes over their seat until they come back. Same lockstep and replay checks as 1v1 (every player's replay is re-run by the server). Results show both teams, with Rematch.
- **Global leaderboard (Friends tab):** the top 100 players by **verified trophies**, with your own rank even outside the top 100. Anti-cheat: before a battle against a bot the server picks the seed (and how strong the bot is); afterwards the game sends only your own moves and the server re-runs the whole battle, bot included (`packages/chaos-core/src/botmatch.ts`, about 40 ms per battle), and counts the trophies only if it ends the same way. Leaving a battle, or a battle that never reports back within 30 minutes, counts as a loss. **Online 1v1 counts too:** when the room has re-run the players' replays and confirmed the result (or the other player left), both players win or lose trophies like any battle (+30 / −20, never below the arena floor), on their stored progress and on the leaderboard; each match counts once, and only between two players the server knows (anyone playing without an account makes it a friendly). The results screen shows the change. **2v2 stays friendly** (no trophies), and codes never change leaderboard trophies. The tutorial's first battle is the one result the server takes as reported (it can only give one Wooden chest).
- **Progress is stored on the server** (`packages/chaos-core/src/progress.ts`, `apps/chaos-relay/src/directory.ts` `/api/sync`, `apps/chaos-clash/src/online/progressSync.ts`): owned cards, card levels, copies, coins, gems, chests, trophies, quests, the shop and codes, linked to your player id (so the save code carries it). Every change the game makes (open a chest, upgrade, buy, claim, redeem, finish a bot battle) is applied on the phone at once and queued as an "op"; the server applies the same ops with the same rules and its own clock, and its copy replaces the phone's. A bot battle sends the player's moves and the server re-runs it (cards you don't own, wrong levels, a bot weaker than your trophies, the same battle twice or two battles closer together than they lasted are refused). Battles against bots work offline: they wait in the queue and count when the phone is back online; anything the server refuses is undone with a message. Settings shows "Progress saved on the server" / "Offline: N changes will sync…". Online 1v1 / 2v2 rooms take every player's card levels from the server (level 1 for an unknown player), never from the phone. The first sync of an existing player keeps their phone's progress once (impossible numbers are cut: card levels their XP can't explain, more than 2,000,000 coins or 100,000 gems); leaderboard trophies still start at 0.

**Battle screen:** the opponent's name and trophies are top-left and the timer top-right. Health bars: enemy towers show theirs above the tower, yours below; main towers show only a level badge until they're hit; units get a small bar only once damaged. When a card is played its name pops up for a moment. In the bottom panel, the **⋯** button has sound and *Leave match*.

**New cards (Update A):** Void Colossus (Mythic, Black Hole ability), Raven Queen (Legendary; ravens steal elixir), Mecha Shark (Epic; tunnels anywhere and bites), Graffiti Kid (Epic; paint speeds allies and slows enemies), Skate Goblins (Rare; kickflip over the river), Bubble Cannon (Rare building; traps enemies in bubbles), Firefly Drones (Common; four tiny flyers), Pogo Bot (Common; bounces over the first enemy). Each has 3 chaos upgrades, its own sounds and effects, and an unlock arena.

**New cards (Update C):**
- **Sabre-tooth** (Rare, 4): pounces on the first enemy it sees; that bite does double damage. Unlocks in the Junkyard.
- **Ninja Frog** (Rare, 3): can't be targeted for 3 s after it lands, or until it attacks. Its tongue yanks the first enemy it hits towards it. Neon Rooftop.
- **Boom Box** (Rare building, 4): sound waves damage and knock back every ground enemy nearby. Neon Rooftop.
- **Jetpack Chimp** (Rare flyer, 4): banana bombs burst on the ground. Sunny Park.
- **Woolly Mammoth** (Epic, 6): goes for buildings and tramples troops in its way. Junkyard.
- **Time Warp** (Epic spell, 2): a 5 s bubble where enemies move and attack at half speed and your troops are 45% faster. Alien World.
- **Thunder Rhino** (Legendary, 5): after a short run it charges in a straight line, and what it rams is stunned. Alien World.
- **Phoenix** (Mythic flyer, 6): when it falls it becomes an egg that hatches it back once, at half health. Ability *Rebirth Flare* (2 elixir): a fire nova that hurts enemies and heals your troops. Lab.

Each has 3 chaos upgrades, its own sounds and effects, rendered card art, a card info page, bot support, and a model built in code. A Tripo model can replace any of them: see `apps/chaos-clash/assets-src/models/README.md` for the file names.

**Painted card art:** put `apps/chaos-clash/assets-src/cards/<cardId>.png` (or `.webp`) in the repo and that picture is used for the card instead of the rendered one (cropped and resized automatically; see the README in that folder). Rendered card pictures use a 3/4 hero shot on a rarity-coloured backdrop.

**Art:** the 11 original cards, the Storm Wyrm, Void Colossus, Raven Queen and the towers use real 3D models (`apps/chaos-clash/public/models`, made from `assets-src/models`, see that README), rigged and animated in code. The other cards, and every unit when *Units: Classic* is picked, are stylised 3D models built in code from the concept art in `apps/chaos-clash/concept` (`apps/chaos-clash/src/models`): rounded shapes, 3-tone cel shading, a dark outline of the same thickness everywhere, a rim light and glowing parts (with bloom on High graphics). Surfaces are "painted" in the shader: metal gets scratches and a shiny highlight, rust gets darker patches, fabric gets a fine weave, slime looks wet; creases are darkened (baked ambient occlusion) and edges are lightened. The card pictures are rendered from those same models when the game loads. Effects use one hand-painted sprite sheet (smoke puffs, fire, sparks, ice, portal swirls). There are no floating damage numbers: health bars drain smoothly with a lighter "chip" that catches up.

**Arena:** 29 × 52 tiles (about 30% more room than before, so the big models fit); units walk 25% faster than their listed speed so matches stay lively. Around the field: Tripo-model bridges, trees, rocks, lamp posts and team banners, different in every arena (`npm run props` builds them from `apps/chaos-clash/assets-src/props`). Every unit is drawn to fit its ground footprint. Towers: main 3500 HP / 80 damage, side 2050 HP / 62 damage.

**Layout lessons (kept from the reference screenshots, which were removed once the layout work was done):**
- *Battle:* timer in a box top-right, the opponent's name and trophies top-left; enemy tower bars sit above the towers and yours below; a main tower shows only its level badge until it's hit; units get a small bar (with a level badge) only once damaged; a played card's name and level pop up for a moment; the bottom panel holds the 4 cards, the "next" card and a big elixir number on the bar.
- *Menus:* a slim top bar (level, coins, gems); a 5-tab bar at the bottom that also swipes; the Battle tab is a big arena diorama with the trophy road and one huge Battle button; the deck is 2 rows of 4 with the average elixir underneath; shop sections have a title ribbon and a timer; the social screen is a title bar with small tools, a darker inset list and wide action buttons at the bottom; game modes are a list of "ticket" cards with dividers.
- *Readability on a phone:* chunky title font with a dark outline / drop shadow on everything over art, 44 px minimum tap targets, safe-area padding at both ends, sheets that scroll inside the screen (dvh), and one accent colour per meaning (blue = you, red = enemy, teal = teammate, gold = rewards).

**Sound:** real recorded sound effects (CC0 packs, see Credits) layered with small sounds made in code (a low thump, a sparkle, a brass sting). Every unit has its own deploy, attack and death sound. Menu and battle have different music; the battle music speeds up and brightens at Double Elixir and again at Overtime, with a short sting at each start. Files: `apps/chaos-clash/public/audio` (all clips are in one file, `sfx.mp3`, with timings in `sfx.json`; rebuilt by `scripts/chaos-audio/build_sprite.py`).

**Progression (no real money anywhere):**
- **Currencies:** coins and gems, earned from chests, the trophy road, daily quests and achievements.
- **Card rarities:** Common, Rare, Epic, Legendary, plus Mythic and GOD for cards that come later. Each rarity has its own frame; Mythic and GOD frames are animated.
  - A Mythic unit on the field shows an ability button (2 elixir, then a cooldown).
  - GOD cards only drop from the Chaos Chest, at a tiny chance.
  - A deck can hold at most 1 Mythic and 1 GOD.
- **Card levels 1-10:** each level is about +10% HP and damage. Upgrades cost copies and coins: rarer cards need fewer copies but more coins.
- **Player level:** comes from upgrades and wins. Your towers fight at your player level.
- **Chests:** 4 slots, and a win gives the next chest from a fixed cycle.
  - Only one chest unlocks at a time, and timers keep running while the game is closed.
  - Gems open a chest early (1 gem per 3 minutes left). Unlock times: Wooden 5 min, Silver 30 min, Gold 1 h, Legendary 3 h, Chaos 4 h.
- **Trophies:** a win is +30 and a loss -20, but you never drop below your current arena's start.
- **Arenas:** Sunny Park (0), Neon Rooftop (400), Junkyard (1000), Alien World (2000), Lab (3500). Each arena unlocks new card drops.
- **Bots:** there's no difficulty setting. The bot's skill, deck, card levels and tower level come from your trophies: beginner in Sunny Park up to expert in the Lab, sliding smoothly inside each arena. Its deck is random but sensible (only cards unlocked at your arena), each card's level is rolled in the arena's range, and it has a fun name. Every number is in **`packages/chaos-core/src/botTiers.ts`**; `arenaBots.test.ts` checks an average player wins about 45-60% in every arena (`test-results/chaos-arena-bots.md`).
- **Trophy road:** chests, coins, gems, arenas, tower skins and card backs.
- **Quests and achievements:** 3 daily quests that reset at midnight, plus one-off achievements.
- **Saving:** progress is saved on the device (versioned, with migrations; old saves carry over).
  - Settings → Save code moves your progress to another device. Edited codes are refused.
- **New players:** a short tutorial covers your first battle, first chest and first upgrade.
- **Where the code lives:** all the rules (and their tests) are in `packages/chaos-core/src/economy.ts` and `save.ts`.
- **Progression check:** a simulated "200 games" run writes `test-results/chaos-progression.md`.

**Graphics backend:** the game draws with three.js' WebGPURenderer. Where the browser offers WebGPU (Chrome on ChromeOS / desktop, Safari on recent iOS) it starts on WebGPU; the first time, while you're in the menu, it quietly benchmarks a busy 36-unit battle on WebGPU and on WebGL2 and keeps the faster one for that device (remembered for 30 days). If WebGPU ever crashes, the game switches to WebGL2 on the spot and remembers that. Same materials and look on both. Add `?perf` to the address to see frame rate, frame time, draw calls and which backend is in use (and why); `?backend=webgl` or `?backend=webgpu` forces one, `?rebench` measures again.

**Graphics settings:** High = up to 2x pixel density, sharper shadows, bloom and extra model detail. Low = up to 1.5x pixel density and simpler models. Both use anti-aliasing and never drop below 85% resolution.

**Tweaking balance:** every card's numbers and all 87 chaos upgrades (3 per card) are in **`packages/chaos-core/src/balance.ts`**. Change a number, and the tests re-measure win rates over 400 bot-vs-bot matches (`test-results/chaos-balance.md`).

**How it's built (and why online works):** the game rules (`packages/chaos-core`) are plain TypeScript with no graphics. They run at a fixed 20 steps per second with seeded random numbers, and every player action is a timestamped command. Same seed + same commands = exactly the same match (there's a test for that), so online matches only send commands: 1v1 Friends runs on a small Cloudflare relay (`apps/chaos-relay`, see `docs/online-switch-on.md`). The 3D view (`apps/chaos-clash`, three.js WebGPU renderer with WebGL2 fallback) just draws whatever the rules say.

### Play it like an app (Home Screen)

- **iPhone:** open the game in Safari, tap **Share**, then **Add to Home Screen**. It opens full screen with its own icon and launch screen. The game shows this guide once, after your first battle; Settings → *Add to Home Screen* shows it again.
- **Chromebook / Android:** Chrome offers **Install** (address bar, or the game's one-time prompt). It opens in its own full-screen window.
- Offline play isn't supported; the game still needs the internet.
- Icons and launch screens are made by `node scripts/make-app-icons.mjs` (into `apps/chaos-clash/public/app/`). The manifest is `apps/chaos-clash/public/manifest.webmanifest`.

## Room Scan: how to use it

Open the link, wait for the loading bar, then **click** (laptop) or **tap** (phone) to enter.

**On a laptop**
- **W A S D** or the **arrow keys** to walk
- **Move the mouse** to look around (the pointer is hidden while you explore)
- Hold **Shift** to walk faster
- Press **Esc** to get your mouse pointer back. Click to carry on.

**On a phone**
- **Left thumb**: put it anywhere on the left side and slide to walk (a joystick appears under your thumb)
- **Right thumb**: drag on the right side to look around
- **Phone button** (top right): turns on "motion look", so you can look around by moving your phone. On iPhone you'll be asked to allow motion access.
- **Gear button** (top right): Settings

**Settings (gear button)**
- **Quality**: *Auto* is best for most people. *Low* is smoother on older devices. *High* is sharper.
- **Look sensitivity**: how fast the view turns
- **Invert Y**: flips up/down looking
- **Effects**: a soft glow on bright areas plus darker corners. Turn it off for a slightly faster, plainer look.

Your settings are remembered on that device.

### Tip: the debug panel
Add `?debug` to the end of the address (for example `…/Games/room/?debug`) to get:
- an FPS (frames per second) counter
- sliders to level, turn, raise/lower and resize the scan, and to change eye height and room size
- overlays that show the floor (y = 0), the walkable area and the room box
- a "Gaps & clean-up" section: switch the backdrop (and the older flat stand-ins) on/off, a haze towards the unscanned side, and a live floater threshold that hides faint splats as you drag it
- a **"Copy config JSON"** button. If you adjust things and like the result, press it and paste what it copies into a message to Claude. Claude will save it so everyone sees your fixed version.

You can also try a different scan without changing anything: add `?scan=room` to the address.

---

## Getting *your* room in (the steps only you can do)

The page shows **your room**: your Polycam capture, fetched from its public share link. The public sample room is still available at `?scan=sample`.

**Easiest way to send a new scan:** in Polycam, make the capture shareable (public or unlisted), copy the share link and send it to Claude. Claude downloads the Splat PLY from Polycam's public share record (the same way KIRI Maker does), checks it isn't corrupted, and runs it through the pipeline. Only works for captures you've shared and that are your own.

**Or**, if you'd rather upload the file yourself:

1. In **Polycam**, open your scan → **Export** → choose **Splat** and the **PLY** format. Save it to your phone or Chromebook ("Files").
2. On GitHub, open this repository → **Releases** (right-hand side on a computer; on a phone scroll down) → **Draft a new release**.
3. Click **Choose a tag**, type `room-scan-v1`, then click **Create new tag**.
4. Give it any title (for example "Room scan v1").
5. Drag your `.ply` file into the box that says **Attach binaries** (or tap it and pick the file).
6. Wait until the upload finishes, then press **Publish release**.
7. Send Claude the release link. Claude will download it, clean it up, make the laptop and phone versions, check it, and publish it.

The raw `.ply` file is **never** stored in the code itself (it's too big). Only the cleaned, compressed versions are.

---

## What's in this repository

```
packages/engine/   Reusable building blocks for every future project
  renderer.ts        creates the 3D renderer (checks for WebGPU, falls back to WebGL 2)
  capabilities.ts    works out what the device can do (phone? memory? WebGL 2?)
  controls/          first-person walking: keyboard + mouse, touch joystick, phone motion
  collision/         keeps you inside the room and out of the furniture
  post/              visual effects (glow, vignette, tone mapping)
  quality/           low/high quality presets and automatic resolution scaling
  ui/                loading screen, error screen, settings menu, buttons
  debug/             the ?debug panel (lil-gui) and FPS counter
  splat/             loads Gaussian-splat files with Spark
apps/room/         This project. Small, because it mostly uses the engine.
  src/config.ts      ← the ONE value that picks which scan to show
  public/scans/      processed scans: desktop.spz, mobile.spz, scan.json
scripts/           The asset pipeline that turns a Polycam PLY into web-ready files
tests/             Automated tests (Vitest unit tests + Playwright browser tests)
site/              The landing page that lists all projects
.github/workflows/ Builds, tests and publishes the site on every change to main
```

### What the asset pipeline does (`scripts/process-splat.mjs`)
1. Prints how many splats the scan has and how big it is.
2. Works out which way is "up". Polycam scans are often tipped over or upside down. It does this by finding the big flat surfaces (floor, ceiling, walls).
3. Finds the floor and puts it at height 0, lines the walls up with the grid, and checks the size looks like real metres (if not, it assumes a ~2.5 m ceiling).
4. Cuts away "floaters": the cloud of stray blurry blobs around the room. It finds the room's real footprint (the biggest densely-filled area seen from above), keeps that plus a small margin, drops oversized blobs, then measures the room again on the clean version.
5. Cleans up *inside* the room too:
   - nearly invisible haze and lone stray splats;
   - "ceiling haze": white ceilings are hard to scan, so their splats often end up smeared through the air. Anything floating in open air is removed, but anything above something that stands on the floor or a dense wall (furniture, the picture wall, shelves, the chandelier) is kept.
6. Works out what the camera never saw: which stretches of wall are missing, the ceiling height, and the colours of the walls, floor and ceiling.
7. Makes a **colour-matched backdrop**: a closed box just behind the real walls (plus floor and ceiling) whose colours continue the real scan into any holes, fading into a plain painted wall with a skirting board and cornice where nothing was captured. Wherever the scan has a gap you see the room's own colours, never black.
8. Builds a top-down map of where the furniture is, so you bump into it instead of walking through it. You also can't walk up to unscanned walls. Picks a starting spot near a real wall, facing the best-captured part of the room.
9. Writes two files: a full-detail one for laptops and a lighter one (about 1.2 million splats) for phones, both under 50 MB, in the compact **SPZ** format.

Phones and low-memory devices automatically get the lighter file. On phones the viewer also builds a "level of detail" version as it loads, so it draws fewer splats when they're tiny on screen.

---

## For Claude / developers

```bash
npm ci                     # install exact pinned versions
npm run dev                # local dev server for apps/room
npm run dev:chaos          # local dev server for Chaos Clash
npm test                   # unit tests (Vitest): rules, economy, bots, online relay
npm run build              # production builds of apps/room and Chaos Clash
npm run test:smoke         # the quick @smoke browser set (what pull requests run)
npm run test:e2e           # the full browser suite (Chromium desktop + iPhone size, real WebKit iPhone)
npm run test:ports         # stop leftover test servers on ports 4173/4174/8787
npm run typecheck
```

Browser tests always start fresh servers; `test:e2e` / `test:smoke` stop leftovers first, so an old build can never answer. Tests tagged `@manual` (art sheets, perf, full-size scan screenshots) only run when asked for by name.

**CI** (`.github/workflows/deploy.yml`): a pull request runs type check + unit tests + build in one job and three quick browser jobs in parallel (desktop, real WebKit iPhone, one online match). `main` runs the full browser suite in 4 parallel shards, then deploys the relay (if the Cloudflare secrets are set) and the site. Playwright browsers are cached between runs.

Process a scan (needs the raw PLY, kept in `.cache/`, which git ignores):

```bash
npm run splat -- --name room --polycam https://poly.cam/capture/<id>
npm run splat -- --name room --release room-scan-v1
npm run splat -- --name sample --input path/to/file.ply
```

Useful options: `--force-up 0,1,0` (skip up-axis detection), `--room-height 2.6` (used when the scan isn't in metres), `--mobile-splats 1000000`, `--no-clean` (skip the floater cleanup that keeps only the room's dense footprint), `--max-blob 0.6` (drop blurry splats bigger than this many metres), `--gpu-floaters` (extra floater removal with splat-transform's GPU voxel filter; slow without a GPU).

Then set `ACTIVE_SCAN` in `apps/room/src/config.ts`.

**Tech:** three.js 0.187, Spark 2.4 (`@sparkjsdev/spark`, WebGL 2), pmndrs postprocessing 6.39, lil-gui, `@playcanvas/splat-transform` 3.12, Vite 8, TypeScript 7, Vitest 5, Playwright 1.63. All versions are pinned exactly.

## Credits
- **Chaos Clash sound effects** (all CC0 / public domain, from [OpenGameArt](https://opengameart.org)): Kenney's "50 RPG sound effects", "51 UI sound effects", "63 Digital sound effects", "85 short music jingles", "Interface Sounds" and "Sci-fi Sounds" ([kenney.nl](https://kenney.nl)); "75 CC0 breaking/falling/hit sfx" and "25 CC0 bang/firework sfx" by rubberduck; "150 combat sound effects" collected by untamedpixels.
- **Chaos Clash music** (CC0): "Battle Theme A" by cynicmusic (battle), "Adventuring Song" by scribe (menus), both on OpenGameArt.
- Sample scan: "Playroom" from the Deep Blending dataset (Hedman et al., 2018), trained with 3D Gaussian Splatting and shared in the [Voxel51/gaussian_splatting](https://huggingface.co/datasets/Voxel51/gaussian_splatting) dataset (Apache-2.0). It's only a placeholder until your own scan arrives.
- [Spark](https://sparkjs.dev) by World Labs, [three.js](https://threejs.org), [postprocessing](https://github.com/pmndrs/postprocessing), [lil-gui](https://lil-gui.georgealways.com), [splat-transform](https://github.com/playcanvas/splat-transform) by PlayCanvas.
