# Chaos Clash audit

An independent audit of the preview branch (`claude/pensive-lamport-ot7tjm`) compared with `main`.
Each issue gives its severity, where it is, the evidence, and its status.

- **Fixed:** the auditor fixed it, in the PR linked.
- **Fixed live:** a hotfix to `main` (deployed ahead of the preview), then the same change on the preview branch.
- **For Astra:** the code sits in files Astra's open PRs are changing (#115, #119, #121, #122), so the auditor left it to avoid clashes.

Audited: preview `1c666cb`, 2026-12-06.

**How it was checked**
- The real relay run locally (`wrangler dev --local`) and driven by scripts.
- Unit and relay tests: `npx vitest run packages apps/chaos-relay` ×3, 255/255 passing every time, no flakiness.
- The deployed preview captured on every screen at iPhone (390×845) and Chromebook (1366×768) size.
- WebKit busy-battle timing on the preview and the live site.

**Main points**
- Most security and online issues below are **already live on `main`**, because the relay is shared.
- At audit time the preview did not change the sim (byte-identical to `main`). That changed with #119 (protocol v5, replay v4): see the handover below.

## Summary

| # | Severity | Issue | Status |
|---|---|---|---|
| S1 | critical | A brand-new account can import a maxed-out profile on first sync | Fixed live (#133, preview #134) |
| S2 | high | Daily login reward and the shop's free gift can be claimed without limit by changing time zone | Fixed live (#133, preview #134) |
| S3 | high | `/api/result` raises verified trophies for accounts with no server progress (any card levels), and has no pace check or rate limit | Fixed live (#133, preview #134) |
| S4 | high | A trophy loss can always be dodged: a bad record deletes the match without counting it as a loss | **Fix in #146** (a failed check now counts as a loss) |
| O1 | high | In ranked 1v1 the loser can void the result: a garbage replay, a bogus hash after the end, or two moves on one tick | **Fixed** (online-result-fixes PR) |
| O2 | high | Honest replays are rejected when two moves share a tick, because the server's log order differs from the sim's | **Fixed** (online-result-fixes PR) |
| S5 | high | Win-trading: an opponent who leaves gives a verified win without any replay | **Fix in #146** (3 counted results per pair per day; leaving in the first minute gives no trophies) |
| O3 | high | 2v2: one network blip with no human left closes the room for good, so the rejoin fails | For Astra |
| S6 | medium | CPU denial of service: `/api/sync` isn't rate-limited and each call can replay 10 forged battles | **Fixed** (#147: per-address limit, 240 a minute by default) |
| O4 | medium | A relay restart mid-match restores a snapshot up to 20 s old, so the match desyncs and is voided | For Astra |
| O5 | medium | `BOT_MATCH_VERSION` wasn't bumped with the Dec 5 rules change | **Fixed** (now 3; the release rehearsal shows old records refused as `version`) |
| O6 | medium | A crafted bot-battle record (pickMod choice −1) crashed the server re-run | **Fixed** in #130 |
| P1 | medium | Desktop High busy battle uses 166–170 draw calls; the test limit is 150 | Decided: option A (#136) |
| S7 | low | Room-join rate limit is keyed on a device id the client picks | For Astra |
| S8 | low | Public profile stats come from the phone for accounts without server progress | For Astra |
| O7 | low | 2v2: the bot's queued moves still run after the human rejoins | For Astra |
| O8 | low | `sendResume` keeps a stale sequence buffer | For Astra |
| O9 | low | The state hash skips offers, status effects and zones, so desyncs are caught late | For Astra |
| U1 | low | "Ranked" in Game Modes is a hard-coded locked tile ("Unlocks at 1000 trophies") that never unlocks | For Astra |
| U2 | low | The Settings title is dark navy on blue and hard to read | For Astra |
| U3 | low | Two Trophy Road prizes share 2600 trophies (Neon Glow and Spore Patrol) | For Astra |
| T1 | low | Running the unit tests rewrites the tracked `test-results/chaos-balance.md` | For Astra |
| T2 | medium | Test gaps (below) | For Astra (O1/O2 cases now covered, #145) |
| T3 | medium | WebKit smoke test crashes ("Target page closed") when Battle is tapped while the detailed troops still stream in | **Fixed in tests** (below) |
| U4 | medium | Laptop/Chromebook battles: the enemy king's health bar hid under the opponent name and crown boxes | **Fixed (#154)** |
| T4 | medium | Three browser tests had fallen behind the game (two ability buttons, the Leave confirm dialog), found only by the full suite | **Fixed (#155, #156)** |
| T5 | medium | Tournament ledger (open PR #153): a late or missing Room result leaves the run stuck for the week | For Astra (below) |

## For Astra: anti-cheat hotfix (S1 to S3)

S1, S2 and S3 were fixed on `main` first (live) and then merged onto the preview (gsz9dypv4f-ship-it/Games#134). If you have open PRs that change `apps/chaos-relay/src/directory.ts`, `worker.ts` or the relay tests (#115, #119, #122), please rebase them onto the preview. Keep in mind:
- **First sync:** it no longer imports progress for new accounts. Relay test files that set up accounts with `migrate` need `MIGRATE_BEFORE: 9e15` in `startLocalRelay` (the browser tests' relay has it too).
- **Bot results:** `/api/result` needs server progress and real battle time. Tests that report wins straight away need `BATTLE_PACE: 0`.
- **Time zone:** the server keeps it in `progress.tz`; the op's `tz` only counts the first time, or once a week.

**Checked live after the deploy (2026-12-06):**
- **Normal new player:** tutorial, first chest and daily reward all accepted.
- **S1:** a 9.9M-coin import on a new account is ignored (100 coins, 10 gems, level 1).
- **S2:** a second daily reward and free gift in another time zone are refused.
- **S3:** a bot result with no server progress gets 409 `sync_first`, and an instant result gets `too fast`.
- **Site:** the live site loads at iPhone (390×844) and Chromebook (1366×768) size, `/api/me` and `/api/sync` return 200, and there are no console errors.

## Handover: Astra's queue merged by the auditor (2026-12-06)

Astra was away, so the auditor merged her open preview PRs in order, without force-pushing, and wired in the held reward rules. Start here.

**Merged onto the preview, in order:** #131 (this file), #136 (draw-call budget), #105, #118, #119, #120, #121, #122, #123, #124, #125, #126, #127, #128, #129, then the rewards PR (below). #93 (to `main`) was left alone.

**How each one was merged:** the preview branch was merged into the PR's branch, each later PR merged the one before it, and the PR merged only once its CI (typecheck, unit tests, WebKit iPhone, desktop and online smoke) was green. The full suite ran locally on #105 (582 tests) and on the combined result (632 tests). The combined build was checked at iPhone (390×844, WebKit) and Chromebook (1366×768, Chromium): home screen, then into a battle, with no errors.

**Conflicts resolved (check these first if something looks off):**
- `render/fx.ts` (#105 vs Worldsplitter): both kept. Mythic signatures and the UNSTOPPABLE aura sit beside the Worldsplitter overlay.
- `chaos-relay/src/directory.ts` (#122 vs anti-cheat): the anti-cheat first-sync rules are kept. The Quest Journal is added on top: `questJournal` is dropped from old-account imports, and `refreshJournal` runs on the import, new-account and existing-account paths.
- `chaos-core/src/progress.ts`: `SERVER_FIELDS` includes `questJournal`, and `ServerProgress` keeps `onboardingTips` (both PRs).
- `chaos-core/src/index.ts`, `chaos-online/src/room.ts`, `game/match.ts`, `online/flow.ts`, `main.ts`: both sides kept (journal + events, coach + battle moments, accessibility + warm-up).
- `apps/chaos-relay/test/directory.test.ts` (on #120): the bot's trophies now come from the server's own progress, so the old "bot is at least the 50 trophies sent" check was flaky and now checks "at least your verified trophies".
- `tests/e2e/online.spec.ts` (on #123): Battle Moments counts the trophy change up, so the online 1v1 test now waits for the number to land (it read +23 on the way to +30).
- #119's CI hit the known 2v2 same-tick replay rejection (O2) once. It passed 4/4 locally and on the one allowed rerun; O2 is still open.
- `apps/chaos-relay/test/anticheat.test.ts`: #122 replaces the phone-side `login` op with the Quest Journal (server UTC days, so switching time zones can't repeat it). The tests now use the shop's free gift for the time-zone check, and also check that the old `login` op is refused.

**Things to know:**
- **Versions:** #119 brings protocol v5 and replay v4. The preview no longer shares the sim with `main`, so preview and live clients can't play each other. The relay only deploys from `main`, which is still v4. Ship the app and relay together when this goes to `main`.
- **Draw calls:** the desktop budget is 185 and phones stay at 130 (`tests/e2e/models.spec.ts`).

**Rewards (wired by the auditor, all on the relay through `applyOp`):**
- **Chests:** any card can drop in any arena (`chestPool()`: every card except GOD and dev cards). The arena still sets how many cards and coins. A card the player doesn't own yet is 3× likelier within its rarity (`NEW_CARD_BOOST`). Cards are only ever counted as owned from the server's own profile.
- **Reactor Rex:** `SPECIAL_DROPS` in `economy.ts` gives 0.5% from a Chaos Chest and 0.1% from a Legendary Chest, nothing from other chests, and the general GOD roll never picks it. The roll is always made, so adding the card later doesn't change other chest contents. **The card itself doesn't exist yet:** that's Astra's design job (model, art, stats). Register it with id `reactorRex` and rarity `god` and the drops switch on.
- **Reactor Rex secret code:** in `SECRET_CODES` as a salted SHA-256 hash only. Until the card exists, redeeming it saves Rex as a pending card, which is granted automatically once the card is added. The plain code is not in the repo; the owner has it.
- **Tests:** `packages/chaos-core/src/rewards.test.ts` covers the pool, the boost, Rex's rates (with a test card registered) and the code entry.

## For Astra: Reactor Rex and the menu backdrop (2026-12-06, afternoon)

### Reactor Rex: a second version exists, compare before merging yours

While you were away the auditor built the GOD card **Reactor Rex** (card id `reactorRex`) on the preview. **If you have your own unmerged Rex, please compare the two and keep the better model and art. Don't add a second card:** there must be exactly one `reactorRex` entry in `GOD_CARDS`.

What is in this version and where:

- **Card and stats:** `packages/chaos-core/src/godCards.ts`. Cost 9, 7000 HP (the most in the game), very slow (0.5), ground stomp that hurts and briefly stuns troops around its target.
- **Chaos upgrades:** `chaos.ts`, added by id after the `CHAOS` object (Tremor Steps, Reactor Hide, Meltdown Core, Atomic Fury). They reuse existing upgrade icons.
- **Ability, Atomic Breath (2 elixir, 14 s cooldown):** a new `breath` zone in `sim.ts` (`useAbility`, `breathPrey`, `updateBreath`). It charges for 1.2 s, then a 3 s beam turns slowly toward the nearest enemy troop within 6 tiles. It does heavy troop damage and half damage to towers and buildings. It pauses while Rex is frozen or stunned. GOD cards can now use abilities (`canUseAbility` allowed only mythics before).
- **Visuals and sound:**
  - `render/fx.ts` `breathFx` and the `breath` event: rising blue sparks, beam glow, scorch marks, screen shake.
  - `Fx.plateGlow`: plate fill 0..1 per unit id, for the model's plate emissive.
  - `game/match.ts`: the sounds.
- **Bots:**
  - `bot.ts` treats Rex like the Void Colossus: it saves up, then plays it at the back as a tank and backs it up.
  - Bots breathe only when enemy troops are in reach.
- **Balance:** `rexBalance.test.ts` runs 480 battles between two strong bots, one deck swapping a card for Rex. Rex wins 63.5% (the target is 60-65%). `reactorRex.test.ts` checks:
  - the charge delay;
  - the beam tracking and destroying a troop;
  - towers taking half;
  - a frozen Rex holding its fire;
  - the stomp.
- **Model and art:** made in Blender, headless. Original design (not based on any film monster). See the model section below once it lands: `tools/blender/models.py` (`reactor-rex`), the `kaiju` style in `anim.py`, `public/models/reactor-rex.*`, `public/cards/reactorRex.webp` and `public/cards/hero/reactorRex.webp`. To swap in your model, replace the source GLB or the packed files and keep the `reactorRex` card id.
- **Rewards (already wired):** 0.5% from Chaos Chests, 0.1% from Legendary Chests, and the secret code (salted hash in `codes.ts`).

**Preview-only test unlock:** `apps/chaos-clash/src/dev/previewUnlocks.ts`.
- **Why it exists:** the live relay runs the older game (v4) and doesn't know Rex. A code redeemed on the preview would be undone by the next sync.
- **What it does:** the preview remembers cards unlocked by a code and gives them back after each sync. In the live build `IS_PREVIEW` is `false` and the code is dropped (checked: not in the live bundle).
- **Remove it** once the relay ships with Rex.

### Menu backdrop (Option A, backgrounds only)

The home and menu screens now sit on a full-bleed painting of the player's current arena (gsz9dypv4f-ship-it/Games#138). It is built to be extended by your full Option A rebuild:

- **Module:** `src/ui/menuBackdrop.ts` and `menuBackdrop.css`. The API is `mountMenuBackdrop`, `setMenuArena`, `setMenuArenaForTrophies` and `setMenuBackdropVisible`. The CSS variables are `--menu-arena-art`, `--menu-arena-fallback` and `--menu-scrim`.
- **Images:** `public/menu-backdrop/<arena>.webp`, made from your arena unlock panels by `scripts/bake-menu-backdrops.mjs`. To use real Arena World art, drop in new files with the same names.
- **Missing mockups:** no Option A mockup was found in `art-astra/ui/`, so nothing new was painted.

## Security and cheating

### S1 (critical): import a maxed-out profile on first sync

**Where:** `apps/chaos-relay/src/directory.ts:457-471` and `packages/chaos-core/src/progress.ts:212-240`. Also on `main`.

**Exploit:** make a fresh random id and key, then send:

```
POST /api/sync {id, key, ops:[], migrate:{coins:1e9, gems:1e7, level:14, xp:1e7, trophies:1e6, cards:{<all>:{level:10,count:1e7}}}}
```

**Confirmed on a local relay:** 2M coins, 100k gems, level 14, 10k trophies, and all 45 cards (mythic and GOD included) at level 10. The import caps only limit a single import, and new ids cost nothing. The client can also choose `seed`, which makes chest contents predictable.

**Fix:** ignore `migrate` for ids that didn't exist before the server-progress cut-over, and never take `seed` from the client.

**Status: fixed live** in gsz9dypv4f-ship-it/Games#133 (main) and gsz9dypv4f-ship-it/Games#134 (preview). Only accounts registered before `MIGRATE_CUTOVER` (2026-12-06 12:00 UTC; `MIGRATE_BEFORE` overrides it) keep the one-time import. Newer accounts start from `newProfile` with a server seed, and what they send is applied as ordinary checked ops. On the preview, the import still drops cosmetics, Trophy Road cosmetic claims and verified-trophy achievements, as before.

**Known trade-off (accepted by the owner, 2026-12-06):** a player who last played before 2026-12-02 (when server accounts started) has no account yet. Coming back now creates a new one, so their phone progress (at most about two days of play, as the game launched on 2026-11-30) is not kept.

### S2 (high): unlimited daily rewards by switching time zone

**Where:** `packages/chaos-core/src/economy.ts:468-472` (`claimable: last !== day`), `shop.ts:78`, and `directory.ts:481`, which accepts any `tz` from −840 to +840 on each op.

**Exploit:** send pairs of `{t:'login',tz:±840}` and `{t:'buy',item:'gift:<day>'}`.

**Confirmed:** 200 ops in one request were all accepted, giving +8,550 coins and +245 gems, repeatable forever.

**Fix:** store the time zone on the server (fixed, or rarely changeable), and require `day > lastDay`.

**Status: fixed live** (#133, preview #134). The `progress` table has new `tz` and `tz_at` columns. The phone's zone is taken the first time, and a change only counts once every 7 days (`TZ_CHANGE_MS`). Every op uses the stored zone.

### S3 (high): `/api/result` trusts levels when there's no server progress, and has no pace check

**Where:** `directory.ts:423` (the level check is `prog && …`) and `directory.ts:408-428`. `/api/result` isn't in `WRITES` (`worker.ts:38`).

**Confirmed:** 12 wins in 2.9 s with level-10 cards on a new id raised verified trophies to 360. After the first sync, `{t:'road',i:26}` granted the verified-only `skin.sunny.kite`. The same route reaches the leaderboard and the public badges `badge.ace` and `badge.chaos`.

**Fix:** with no progress row, refuse the result (or treat everything as level 1). Apply `opProblem`'s pace check using `last_battle`, and rate-limit `/api/result`.

**Status: fixed live** (#133, preview #134). `/api/result`:
- returns 409 `sync_first` without server progress (forfeits still count as losses);
- refuses a result that comes back sooner after the match started than the battle lasted (`too fast`; the same check applies to battles sent through sync with a match id);
- is in `WRITES`, so it is rate limited per IP.

Tests: `apps/chaos-relay/test/anticheat.test.ts`.

### S4 (high): losses can be dodged

**Where:** `directory.ts:412` deletes the match before checking the record, then returns `change: 0`. Lines 534-535 do the same for sync.

**Exploit:** after losing, send `/api/result {match, record:{v:0}}`. Confirmed.

**Fix:** a pending match that fails verification counts as a loss.

### S5 (high): win-trading through forfeits

**Where:** `packages/chaos-online/src/room.ts:597-612`. The reason `'opponent left'` counts as verified with no replay, and `directory.ts:554-581` moves both trophy counts.

**Exploit:** two of your own accounts (free via S1). B joins A's room and leaves; A gets a verified win. Repeat.

**Fix:** an early forfeit costs the leaver but gives no win. Also limit repeated pairings and online trophy gain per day.

### S6 (medium): CPU denial of service on the single global Directory object

`/api/sync` isn't rate-limited, and each call replays up to 10 records. That measured 210–330 ms of Directory time per request locally. Failed replays don't count toward the pace check, and every unknown id creates a `players` row.

**Fix:** rate-limit `/api/sync` and `/api/result` per IP and per id, count failed replays toward the pace check, and only register ids through `/api/me`.

### S7 (low): room-join rate limit keyed on a client-chosen device

**Where:** `worker.ts:114`, `join:dev:${device}`.

**Effect:** unlimited guesses at room codes.

**Fix:** also limit joins per IP.

### S8 (low): public stats from the phone

**Where:** `directory.ts:165`. `/api/me` with `stats:{trophies:100000,…}` changes the public profile and friends list for accounts without server progress.

**Fix:** show zeros until server progress exists.

### Checked and fine

- **Secret codes:** salted SHA-256 with a random salt per code. The full git history was hashed against all 14 codes and no plaintext was found. Tests use `TEST-*` codes only.
- **No secrets in the repo:** no `.dev.vars`, `.env`, keys or tokens in the tree or history.
- **Auth:**
  - 128-bit ids and 256-bit keys; only the key's hash is stored.
  - Taking over a registered id returns 403.
  - `/internal/*` can't be reached from outside.
  - Request sizes are capped.
- **The server's copy wins:** it replaces local storage on every sync (S1 is now fixed).
- **Online 1v1:** the server runs the authoritative sim, so a client can't report a fake winner.
- **Duplicates:** match ids are single-use and the last 200 seeds are tracked.
- **New preview cosmetics:** all checked against the server's verified trophies. The only way around them is S3–S5.

## Determinism and online

### O1 (high): the ranked 1v1 loser can void the result

Trophies are reported only when `verified()` is true (`room.ts:596-608`), and any `mismatch` replay makes it false. The loser can trigger that three ways:

- **(a) A garbage replay.** The existing test `room.test.ts:220-224` shows the behaviour.
- **(b) A wrong `hash` after the match has ended.** `onHash` (`room.ts:560-572`) has no status check, so the match status goes from `ended` to `void`. Confirmed.
- **(c) Same-tick moves** (see O2).

**Fix:** report the result from the room's own `m.sim.result`. A bad replay or hash only flags the player who sent it, and hashes are ignored unless the status is `playing`.

**Fixed (overnight 2026-12-06):** `verified()` is the room's own result (every move was already checked against the rules as it was applied); a bad or missing replay is still marked `mismatch`/`missing` against its sender. `onHash` only acts while `playing`. Tests in `room.test.ts` (garbage replays from both players still count once; a late hash can't void).

### O2 (high): honest replays are rejected for same-tick moves

`m.log` is kept in arrival order (`room.ts:536-547`), but the sim sorts by tick, team and type (`sim.ts:298-300`), and the comparison is exact.

**Repro:** a play and a pickMod on the same tick make both honest replays `mismatch`. This happens without cheating in 2v2, because the room bot emits pickMod, ability and play together (`bot.ts:84-111`).

**Fix:** log moves in the sim's applied order.

**Fixed (overnight 2026-12-06):** replays are compared with `m.sim.log` (the applied order, which is what phones record) for every match, as events already did. Test: a card and a chaos pick sent for one tick, card first; both replays `ok`.

### O3 (high): a 2v2 room closes for good when no human is left

`takeover()` sets the status to `closed` (`room.ts:406-409`), so the rejoin gets `not_found`. Confirmed.

**Fix:** keep the room paused for `reconnectMs`.

### O4 (medium): restore from a stale snapshot

The snapshot is saved only every 400 ticks (`room.ts:550`). After a relay restart, clients have moves the server lost, so the match desyncs and is voided.

**Confirmed:** the snapshot was at H=799 against a real H of 1099, losing 5 moves. Every relay deploy hits this mid-match.

**Fix:** save whenever moves were sent, or void cleanly when the snapshot is stale.

### O5 (medium): `BOT_MATCH_VERSION` not bumped

`49afb18` bumped `PROTOCOL_VERSION` and `REPLAY_VERSION`, but `BOT_MATCH_VERSION` is still 2 (`botmatch.ts:15`). Queued or cached old records fail as "result differs" instead of "version", and the rewards are lost silently.

**Fix:** bump all three together, and add a golden-hash test that fails whenever the sim changes.

### O6 (medium): crafted records crashed the server re-run (fixed in #130)

`botRecordProblem` checked only team and tick. A pickMod with choice −1 threw at `MOD_BY_ID[undefined].card` after the match row was already deleted, and inside `/api/sync` it aborted the whole batch.

**Fixed:** every move's shape is now validated. The test is in `botmatch.test.ts`.

### O7 to O9 (low)

- **O7:** clear `p.pending` moves with tick > H when a human retakes their seat (`room.ts:252`).
- **O8:** call `p.buffer.clear()` in `sendResume` (`room.ts:290-292`).
- **O9:** add offers, ability readiness, status effects and zone fields to `hash()` (`sim.ts:1751-1770`).

### Checked and fine

- No `Math.random`, `Date.now` or trig in the sim.
- Sorts break ties by id, and the RNG uses integers only.
- Chaos offers are seeded and replayed, and a player can't pick an upgrade that wasn't offered.
- Bot-battle rewards are recomputed on the server.
- Version checks run at hello for 1v1 and 2v2.
- Settings, quality, skins and emotes are render-only and don't affect the sim.

## UI, performance and tests

### UI

All 12 main screens were captured on the deployed preview at both sizes, with no page errors or console errors.

- **U1:** `apps/chaos-clash/src/ui/menus.ts:833`, the always-locked Ranked tile. Also on `main`.
- **U2:** the Settings title has low contrast (screenshot: iPhone settings capture).
- **U3:** `packages/chaos-core/src/economy.ts`. `skin.neon` (road) and `skin.alien.spore` (verified) both sit at 2600.

### Performance

WebKit, iPhone 13 profile, Medium quality, busy battle with 10 troops. This is software rendering, so compare the two columns rather than the absolute numbers.

| | Preview | Live (`main`) |
|---|---|---|
| Ready to play | 10.3 s | 24.5 s |
| Downloaded | 11.0 MB | 12.6 MB |
| Stalls over 1 s in 15 s | 0 | 3 (worst 6.3 s) |
| Console errors | none | WebGL "vertex buffer not big enough" ×3 |

**P1:** the desktop High draw-call limit test fails at 166–170 against 150 (`tests/e2e/models.spec.ts`). The owner is choosing between:
- **A:** raise the limit.
- **B:** instance the towers.
- **C:** drop the turret-head shadows.

**Decided:** option A. The budget is now 185 on desktop and 130 on phones (gsz9dypv4f-ship-it/Games#136). Measured on the preview: desktop 118, iPhone 88, WebKit iPhone 94.

### Tests

- **T1:** `bots.test.ts:74` rewrites the tracked `test-results/chaos-balance.md` on every run.
- **T2:** gaps:
  - **No golden hash, and no WebKit/JSC run of the sim.** All determinism tests compare two runs in one V8 process, and `online.spec` is excluded from the WebKit project (`playwright.config.ts:32`).
  - **Two decks only.** Replay and room-verify tests use `DECK_A`/`DECK_B`, so the 8 newer cards, GOD cards and the newer mythic abilities never go through a replay round trip.
  - **No tests for the O1–O6 cases:** same-tick moves, a hash after the end, a 2v2 room where every human drops, a stale restore, and malformed records (the last now covered).
  - **Incomplete portability scan.** It skips `chaos.ts`, `godCards.ts`, `botSetup.ts`, `botTiers.ts`, `botmatch.ts` and `names.ts`. They are clean today.
- **T3:** the WebKit tutorial smoke test (`economy.spec`) failed on #145 and #146 with "Target page, context or browser has been closed". Reproduced locally: tapping Battle within a second of Home opening, while the detailed troops still download, crashed WebKit ~3 runs in 5 (live build: 0 in 4, its loading differs). The core dump shows the crash on one of WebKit's own background threads (a native recursion, not JS, not memory: ~1 GB at the crash). It isn't the sound (crashes with WebAudio off), the battle (it crashed before the battle was built) or the overlay. Tests skip the loading screen to save time; real players' loading screen waits for the troops (`?preload` runs: 0 crashes in 8), and with the troops in first: 0 in 8. So the tutorial test now waits for the troops like a real player (5/5 on WebKit). Worth a look on a real iPhone: tap Battle the moment Home appears on a slow connection (over 40 s loading, when the loading screen gives up waiting).
- **T4:** a full local run of the browser suite on the preview (120 tests, 25 min, 2026-12-07)
  found tests that no PR check runs (the full suite only runs on `main`), so they drifted:
  - `layout.spec` laptop (Chromium and WebKit): a real bug, U4, fixed in #154 (the camera keeps the
    enemy king's bar below the top strip on short, wide screens; phones unchanged).
  - `cards.spec`: `.cc-ability` now matches the two (Mythic + GOD) buttons; on WebKit it also hit the
    T3 crash. Fixed in #155 (checks no button is visible; waits for the troops).
  - `online.spec` rematch: the HUD's Leave now asks "It counts as a loss"; the test never confirmed,
    so nobody left. Fixed in #156.
  - Flaky under load only (passed when re-run alone): `owned-deck.spec` (1/1) and WebKit
    `identity.spec` ("WebKit encountered an internal error" on reload; 3/3 alone).
  - Suggestion: run the full suite on the preview before each release PR (it gates the deploy on
    `main` anyway, so a drifted test would otherwise stop the release halfway).
- **Flaky:** `online-friends.spec` (WebKit cancelled-download report) was fixed on 12-06. The full-suite shard 3/8 hung once on the main push run for `afd40cf`; watch for it again.

## Overnight audit of Astra's merges (2026-12-06, night)

| PR | What | Bugs | Server-checked earnings | Determinism / replays | Performance |
|---|---|---|---|---|---|
| #141 Arena World menus and battle UI | UI and CSS only (menus, HUD, results, friends, road) | none found | not touched (no relay, economy or `applyOp` change) | not touched (no sim change) | new CSS only; player names still escaped (`esc`/`escHtml`) |
| #142 exact Reactor Rex | model files + jaw-aimed breath, tail curl | none found | not touched | render only: reads the sim's breath zone to aim, never writes | model files smaller than before (high 798 KB, low 398 KB); one extra `zones.find` per Rex per frame |
| #144 2v2 bot teammates | bot teammate picks, team pings from bots, lobby buttons | none found | not touched (2v2 gives no trophies) | the bot changes only run when `sim.players.length === 4`, so 1v1 bot battles (which the server re-runs) play exactly as before; bot pings are cosmetic and never enter a frame, snapshot or replay | one lane check per bot card play |
| #149 public 2v2 queue | find a stranger for 2v2, one server bot per team | none found | no trophies or rewards from public 2v2 (the result report is 1v1 only); searching needs server progress | seats are bound to the **server-checked** account id (the worker replaces whatever the phone says), blocked players are never paired, rooms are reserved by the server only (`/internal/...` isn't reachable from outside) | see note P2 |

Note on #142: with the exact model the beam now stops at the sim's aim point (`reach = 1`), replacing #140's visual extension for that model. That's a deliberate art choice, not a bug.

Note P2 (#149, low, for Astra): every search poll reads and rewrites the whole queue (up to 1,000
waiting players as one JSON row) on the single global Directory object. Fine at today's numbers;
if public 2v2 gets busy, keep the queue in its own Durable Object or its own table rows.

Note A1 (art sources, for Astra): `art-astra/towers/alien-world/*` differs between `main` and the
preview. `main`'s copy came with #90 (Dec 6, 05:34); the preview's is from Dec 5, 23:02. The game
uses the built tower models, not these sources, so players see no difference. The release-prep
merge (#151) keeps the preview's copy. If #90 fixed the Alien World tower sources, re-apply it on
the preview.

Open PR #153 (tournament ledger, Astra, still in progress, reviewed not merged): server-only
storage for tournament runs, with no routes yet, so nothing is reachable or earnable today. Each
result needs a server receipt, a receipt counts once, a prize is granted in the same transaction
that marks it claimed, and the weekly rule is chosen from the UTC week (server clock, not the
phone). Its tests pass in CI. One thing to settle before the Room is wired up:

Note T5 (#153, medium, for Astra): `settle()` turns a result down once `verifiedAt` is past the
ticket's `expires`, even inside `RESULT_GRACE_MS`; and an opened room (`room_open=1`) never expires
into a loss. So if a Room's result arrives late, or never (both players drop, a replay mismatch),
that player's run stays stuck on the old ticket until next Monday: `makeTicket` keeps handing back
the same expired ticket. Either settle against the attempt's `until_ms`, or let an opened attempt
expire as a forfeit after `until_ms`, and add a test for "opened, no result ever arrives".

## Release audit of Astra's feature merges (2026-12-07, morning)

| PR | What | Server-checked earnings | Determinism / replays | Result |
|---|---|---|---|---|
| #158 tournaments | weekly and regular runs in owner-only Rooms vs a server bot | prizes granted with the claim in one transaction; weeks from the server's UTC clock; internal routes not reachable; entering for another account refused | no sim or replay format change | **one high bug, fixed (#166)**; T5 mostly fixed by this PR |
| #159 season pass | free 28-day pass, crowns from verified battles | crowns only from server-re-run bot battles and verified 1v1s; claims once, atomically | none | fine (notes P3, P4) |
| #160 evolutions | six card evolutions, shards from verified prizes | evolution taken from the server's wallet into the match ticket or room, never from the phone | in the match setup and replay header; state hash covers it; REPLAY 4→5, PROTOCOL 5→6, BOT_MATCH 3→4 bumped | one medium bug (E1) |
| #161 masteries and stars | per-card mastery tiers, stars at max level | progress only from verified battles, one receipt per battle | stars are display-only | fine (note E2) |
| #162 arenas 6-10 + tower trims | five new arenas, ten trims | trims and arena milestones use verified trophies; un-owned trims refused | render-only: same field, towers, river and lanes | one balance question (A2), small notes |

**Feature switches:** the season pass (`SEASON_START_UTC`), evolutions (`EVOLUTION_PREVIEW=1`) and
masteries (`CARD_MASTERY=1`) are **off** on a server unless set. Tournaments and public 2v2 are
always on. The preview's own test server has all three on.

- **Tournament Mirror Match (high, fixed #166):** in a Mirror Match week the player's tournament
  deck is a random event deck, but the Room checked it against the player's account, so most
  players got `bad_deck`, the room expired and every round counted as a loss. First Mirror Match
  week: 2026-12-14.
- **E1 (#160, medium, for Astra):** `opProblem` (`directory.ts`, "evolution differs from match
  ticket") refuses a battle with an evolution when its `matches` row is already gone (synced late,
  after the 30-minute / 3-waiting pruning or the 24 h TTL). The same battle without an evolution
  is accepted. Accept the evolution when the account's wallet has it unlocked, or keep the ticket's
  evolution beyond the row's lifetime.
- **A2 (#162, balance, for the owner and Astra):** chest contents and shop prices scale with the arena
  number (`rollChest`: coins × (1 + 0.6 × arena), cards + cardsPerArena × arena). Arenas 6-10 add
  no cards but raise the top arena from 4 to 9, so a Gold chest at arena 10 gives about 132 cards and
  6.4x coins (it was 72 and 3.4x at Lab). Bots were capped at the old top tier; the economy wasn't.
  If that's not intended, cap the arena number used for rewards at the Lab.
  **Resolved (owner, 2026-12-07):** gentle growth above Lab. `rewardArena` keeps full steps to Lab, then a
  quarter step per arena, for every chest type and the shop gift and deal prices (server-side through
  `grantChest`). Arena-10 Gold is now about 87 cards and 1,090 coins; arenas 1-5 are unchanged.
- **P3 (#158, performance, for Astra):** tournament rooms save the whole room (including the growing
  move log) on every input message, about 20 a second; ordinary rooms save every 20 s.
- **P4 (#159, storage, low):** season-pass receipts are never cleaned up (one row per battle, forever).
- **T6 (#158, low):** a tournament result the Directory refuses (e.g. after the round was already
  expired as a loss) is retried every 5 minutes forever; add a give-up.
- **E2 (#161, low):** mastery progress counts in private friend rooms, so two accounts of one person
  can trade wins for mastery coins, within the existing per-pair daily cap.
- Small: arenas 6-10's milestones on the Trophy Road follow verified trophies while the arena you
  play in follows the phone's trophies (cosmetic); three new arenas have only low-detail tower
  models (High uses them too); Trophy Road claims are stored by position, so a new verified cosmetic
  added before the arena milestones would shift them.
- Size: #162 adds 8.4 MiB of arena files, loaded one arena at a time (each 1.25-1.57 MB, smaller than
  the first five).

## Overnight speed and stability (2026-12-07)

Measured on the preview at iPhone size (390x844), Medium quality, in the headless Chromium and
WebKit browsers here (no GPU: battle frame rates are not meaningful; the JS time is):

| | Before | After |
|---|---|---|
| First visit, menu ready (Chromium, 10 Mbit/s 4G) | 1.17 s, 1.0 MB | 1.07-1.09 s, 1.0 MB |
| Second visit, menu ready (Chromium / WebKit) | 0.37 s / 0.31 s | 0.32-0.47 s / 0.26 s |
| Home menu frames per second (Chromium / WebKit) | 60 / 58 | 60 (a 30 cap from #148 was undone at the owner's request; 120 Hz phones still capped at 60) |
| Busy battle, JS per frame (Chromium) | 8.6 ms | 7.0-7.6 ms |
| Sound engine while the game is hidden | running | asleep (#148) |
| WebKit tap-Battle-at-once crash (tests) | about 3 runs in 5 | 0 in 5 test runs (#150, T3) |

Already in place before tonight: drawing stops while the tab is hidden; pictures and code are
cached with version-stamped names, so a second visit loads from the phone.


## Model refresh audits (2026-12-07)

Astra is replacing weak code-built and Blender models with public models, in batches merged onto the preview.
Budgets come from `docs/art-specs.md`. Speed is measured on local builds of the preview, at iPhone size on Medium quality,
before and after each batch (same machine, two runs each). Battle frame rate is meaningless on this test machine
(no graphics chip), so draw calls, script time per frame and memory are compared instead.

Baseline before any batch (deployed preview, edd7d46): total download 28.0 MB (models 15.7 MB);
menu shown in 2.0 s (Chromium, 4G) and 2.8 s (WebKit).

### Batch 1: #180 (8 Mythic and Legendary models)

Octo Overlord, Junk Golem, Phoenix, Riftjaw Leviathan, The Grand Brass, Mech Titan, Thunder Rhino, Mirror Knight.

- **Licences:** all nine source assets are recorded in `apps/chaos-clash/src/models/model-credits.json`,
  with source, author, licence and changes. All are CC0.
  - Checked on the source pages: the Mint models (phoenix and rhino pages say every model in that library is CC0), and TITAN/06 (atlas-09 ASSET-LICENSE.md, CC0).
  - Octaminator (OpenGameArt): the owner checked the page by hand. It is CC0, by Teh_Bucket; the attribution notice credits Teh_Bucket and raymoohawk (concept by raymoohawk). The Credits screen already lists both names. Octo Overlord is being replaced, so its credit must be removed when the new model lands.
- **Credits screen:** new, at Settings → Credits. It lists every third-party model, with links to the source and the licence. Covered by unit and browser tests.
- **Budgets:** every file is within the phone budgets (Giant/Mythic: 16k high, 6k low).
  - Largest models: Grand Brass, 14,247 triangles high and 5,800 low; Junk Golem, 10,400 high and 5,750 low.
  - Textures: at most 1024 high and 512 low.
  - One skinned mesh per level of detail (LOD).
- **Speed (before → after, averaged):**

  | Measure | Before | After |
  |---|---|---|
  | Battle draw calls, Chromium | 131–137 | 131–149 (noise) |
  | Battle draw calls, WebKit | 48–49 | 44 |
  | Script time per frame, Chromium | 8.6–8.9 ms | 8.5–9.4 ms |
  | Memory | 242 MB | 202–215 MB |
  | Menu load (Chromium 4G, local) | 3.0–3.1 s | 2.9 s |
  | Menu load (WebKit, local) | 0.4–0.5 s | 0.5 s |
  | Menu frame rate | 60 fps | 60 fps |

  No errors.
- **Download:** 28.06 → 29.82 MB (+1.8 MB). Models are 15.67 → 16.78 MB; the rest is the new card portraits. Acceptable.
- **Ability effects:** the Phoenix, Octo Overlord and Junk Golem abilities now play the model's own ability clip, timed from the sim's ability event.
  - Grand Brass's three bells are bound to the Finale effect sockets.
  - Astra checked all five changed Mythic ability cues in battle, in both engines. All 12 replays give identical results.
- **Tests:** typecheck passes; unit tests 911 passed, 17 skipped as expected. Astra's browser suite: 101 passed.
- **Verdict:** OK. Nothing to fix.
- **Owner review:** keeping Phoenix, Thunder Rhino, Mirror Knight, Mech Titan and Riftjaw Leviathan.
  - **Resolved in #182:** see below.

### Batch 2: #181 (6 Epic and Legendary models)

Wrecking Duchess, Mutiny Moon, Woolly Mammoth, Grudge Gorilla, Zeppelin Zapper, Bellhop Behemoth.
Mimic Muncher and Cyber Yeti stay unchanged for a later pass.

- **Licences:** all nine source assets are in the credits ledger and on the Credits screen.
  - Mint models: CC0; checked on the Woolly Mammoth page, which says every model in that library is CC0.
  - Excavator (tevy.dev): CC0; checked on its page.
  - Moon (NASA Goddard SVS): NASA media; the page asks for credit to "NASA's Goddard Space Flight Center", and the ledger gives that credit.
  - **Note (low):** NASA's general reuse guidelines were not checked. They forbid NASA logos and any suggestion of endorsement; the game uses neither.
- **Budgets:** every file is within budget.
  - Largest: Woolly Mammoth (Giant), 14,731 triangles high and 5,136 low.
  - The two fliers fit the mount budget: Mutiny Moon 11,396 / 4,757 and Zeppelin Zapper 10,500 / 4,429.
  - Textures at most 1024 high and 512 low.
- **Speed (before → after):**

  | Measure | Before | After |
  |---|---|---|
  | Battle draw calls, Chromium | 141–144 | 130–145 |
  | Battle draw calls, WebKit | 44–59 | 50–56 |
  | Script time per frame, Chromium | 9.3–10.2 ms | 9.6–9.7 ms |
  | Memory | 202–242 MB | 202 MB |
  | Menu load (Chromium 4G, local) | 3.0–3.1 s | 2.9 s |
  | Menu frame rate | about 59 fps | about 59 fps |

  No errors.
- **Download:** 29.87 → 31.39 MB (+1.5 MB); models are 16.78 → 17.84 MB. Since the baseline, the total is up 3.4 MB (+12%) after two batches.
- **Ability effects:** two effects now come from the models instead of fixed points.
  - Zeppelin Zapper's fourth-shot flash now starts at a socket on the animated model (`FX_Discharge_Tip`), resolved after the unit pose for that frame.
  - Mutiny Moon's moonlet detaches during Moonfall.
  - The sim is unchanged; the 12 replays match in both browsers, per Astra.
- **Tests:** typecheck passes; unit tests 912 passed, 17 skipped as expected.
  - Astra's browser suite: 90 passed, after one retry of an existing desktop leaderboard test that timed out on her machine and then passed. Watch for this one in CI.
- **Verdict:** OK. Nothing to fix.

### Batch 1 fixes: #182

- **Junk Golem and Octo Overlord:** both are back to their exact pre-#180 versions.
  - The model and portrait files are byte-identical to the commit before #180. Octo Overlord goes back to its code-built model, so its two GLB files are removed.
  - Their two third-party credits (Octaminator, Rusty Scrap Robot) were removed from the ledger, which now lists 16 assets across 12 cards.
  - The ability-clip hook now applies to Phoenix only.
- **The Grand Brass portrait:** now has the proper Mythic frame and an opaque backdrop, matching the other Mythic cards (checked visually next to Phoenix).
  - A new test checks that the frame and backdrop are present; the hero cut-out stays transparent.
- **Tests:** the related unit tests passed (281). Astra's full local run: 913 unit tests passed, all 11 signed online tests passed, and 90 browser tests passed. One WebKit test needed its normal in-suite retry, and the WebKit login test also had to be re-run with fresh relay storage. Both were unchanged.
- **Download:** smaller than batch 2, because two models returned to the older, lighter versions.
- **Verdict:** OK.

### Batch 3: #183 (6 troop models)

Sabre-tooth, Jetpack Chimp, Sneakquake, Snowball Roller, Graffiti Kid, Mecha Shark. Lantern Ghost keeps its current model.

- **Licences:** all 12 source assets are from the Mint library, which marks every model in it CC0 (checked for earlier batches). All are in the ledger and on the Credits screen.
- **Budgets:** every model is within the troop budget (10k triangles high, 4k low).
  - High LODs are 9,400–9,450 triangles; low LODs are 3,600–3,800.
  - Textures are 1024 high and 512 low.
- **Speed (before → after):**

  | Measure | Before | After |
  |---|---|---|
  | Battle draw calls, Chromium | 139–148 | 147–166 (noise across runs) |
  | Battle draw calls, WebKit | 43–46 | 48–50 |
  | Script time per frame, Chromium | 8.6–9.0 ms | 8.1–8.3 ms |
  | Memory | 215–228 MB | 202 MB |
  | Menu load (Chromium 4G, local) | 3.0 s | 2.9 s |
  | Menu frame rate | about 60 fps | about 60 fps |

  No errors.
- **Download:** 30.98 → 31.19 MB (+0.2 MB). Since the baseline, the total is up 3.2 MB (+11%) after three batches and the #182 restores.
- **Ability effects:** Graffiti Kid's cosmetic spray now starts at the model's nozzle and eases into the unchanged projectile path. The sim is unchanged, and the 12 replays match in both browsers, per Astra.
- **Tests:** typecheck passes; unit tests 914 passed, 17 skipped as expected. Astra's browser suite: 93 passed.
  - The shop test is fixed: it used to expect a coin gift, so it would have failed on days when the free gift is a Wooden Chest, including 2026-12-08.
  - It now pins the date and checks both gift types. No assertion was relaxed.
- **Verdict:** OK. Nothing to fix.

### Batch 4: #184 (6 models)

Skate Goblins, Pogo Bot, Rocket Kid, Firefly Drones, Ninja Frog, Jet-Rink Courier. Sewer Rats keep their current model.

- **Licences:** all 9 source assets are from the Mint library, which marks every model in it CC0. All 9 are in the ledger and on the Credits screen.
- **Budgets:** every model is within its budget.
  - Swarm members: Skate Goblins 2,960 triangles high and 1,160 low; Firefly Drones 2,930 high and 1,150 low (budget 3,000 / 1,200).
  - Troops: 8,239–9,300 high and 3,340–3,719 low (budget 10,000 / 4,000).
  - Textures: 1024 high, 512 low.
- **Speed (before → after):**

  | Measure | Before | After |
  |---|---|---|
  | Battle draw calls, Chromium | 144–150 | 130 |
  | Battle draw calls, WebKit | 43–44 | 41–45 |
  | Script time per frame, Chromium | 7.4–8.3 ms | 7.6–9.5 ms (noise) |
  | Memory | 190 MB | 190–228 MB (noise) |
  | Menu load (Chromium 4G, local) | 2.9–3.0 s | 2.9 s |
  | Menu frame rate | about 60 fps | about 60 fps |

  No errors.
- **Download:** the full preload grows from 31.24 to 31.31 MB, because the new model files load lazily, only when a deck or battle needs them. The files themselves add 1.5 MB on the server.
- **Ability and attack effects:** Rocket Kid, Firefly Drones and Ninja Frog now start their effects at the animated prop or jaw. Skate kickflip and Pogo bounce are kept. The sim and protocol are unchanged; per Astra, all 12 replays and 3 legacy records match.
- **Tests:** typecheck passes; unit tests 915 passed, 17 skipped as expected. Astra's browser suite: 93 passed, none needed a retry.
- **Verdict:** OK. Nothing to fix.

### Batch 5: #185 (7 buildings)

Tesla Coil, Boom Box, Beehive, Boomerang Bakery, Bumperworks, Whistleworks and Bubble Cannon. Sky Harpoon keeps its current model.

- **Licences:** all 11 source assets come from the Mint library, which marks every model in it CC0. All are in the ledger and on the Credits screen.
- **Budgets:** all within the building budget of 12k triangles high and 5k low.
  - The largest is Boomerang Bakery: 10,200 high and 4,350 low.
  - Textures are 1024 high and 512 low.
- **Speed (before → after):**

  | Measure | Before | After |
  |---|---|---|
  | Battle draw calls, Chromium | 130–155 | 130–143 |
  | Battle draw calls, WebKit | 45–70 | 45–46 |
  | Script time per frame, Chromium | 7.3–8.0 ms | 8.3–9.1 ms (within run-to-run noise) |
  | Memory | 202–242 MB | 202–228 MB |
  | Menu load (Chromium 4G, local) | 3.0 s | 2.9 s |
  | Menu frame rate | about 60 fps | about 60 fps |

  No errors.
- **Download:** full preload 31.37 → 32.55 MB (+1.2 MB); models 17.68 → 18.57 MB.
  - Since the baseline, the total is up 4.5 MB (+16%) after five batches.
  - Menu load time has not changed. The extra bytes load in the background after the menu appears.
- **Effect anchors:** aligned to the new animated models. The sim is unchanged; per Astra, 14 replays of building-deck games and 3 historical records match in both browsers.
- **Tests:** typecheck passes. Unit tests: 915 passed, 17 skipped as expected. Astra's browser suite: 93 passed, 1 of them on retry.
- **Verdict:** OK. Nothing to fix.

## Titan live audit (2026-12-08)

Astra released Titan (#187 into the preview, #188 into `main`); the deploy (run 48078527799) passed the
full browser suite. Audited after it went live.

| Check | Result |
|---|---|
| Secret code | Stored only as a salted hash (`codes.ts`), one-time; the unit test uses a made-up code with its own fixture hash. No `TITAN-`/`REX-` code, key or token in the repo or the live bundle. |
| Server checks | Protocol 7 → 8, bot-match record v6 and replay v7 bumped, so old apps are told to reload and old records can't carry Titan. Server-verified decks still refuse cards the player doesn't own (`unowned_card`). Chest drop (0.5% Chaos Chest) uses its own random stream, so every other chest result is unchanged. |
| Sim | No `Math.random`, trig or clock reads added to sim code. Snap: 1.5 s charge, cancelled by freeze/stun/death, one try per deploy, buildings and towers safe; core tests (`titan.test.ts`, `titanBalance.test.ts`) and the relay 2v2 test cover it. |
| Live | `/health` shows `protocol: 8` and season pass, evolutions and masteries still on. |
| Model budget | 15,784 / 5,920 triangles (Mythic limit 16k / 6k), textures 1024 / 512, loaded only when a deck has Titan (no extra start-up download). Credits entry added. |

Verdict: OK. One low-priority note (not Titan-specific): the battle renderer assumes every unit kind on
the board was set up for one of the decks (`units.ts`, `this.kinds.get(kind)!`). Real battles can't break
that, but a test hook that spawns a card from no deck stops battle drawing. A one-line guard would make it
sturdier; left for a later change.

## iPhone fixes (2026-12-08, release PR #189)

1. **Black models in iPhone Safari.** three's GLTFLoader decodes textures with `createImageBitmap` on
   Safari 17+ and in every iOS WebKit view without "Safari" in its user agent (home-screen app, Chrome on
   iOS). iOS WebKit uploads ImageBitmaps as black once a page holds many large ones, and the model refresh
   roughly doubled the 1024px atlases. Fix: `src/render/gltf.ts` (all 9 loaders) decodes with `<img>` on
   Apple WebKit; the baked-shade multiply has a 0.4 floor. WebKit test: 0 ImageBitmaps, all 36 models in colour.
2. **Old models in the home-screen app.** Model and card-art URLs don't change between versions, so on the
   first launch after an update the old service worker served the new page its old files; home-screen apps
   are usually resumed, not relaunched. Fix: `src/swUpdate.ts` + a build stamp in `index.html`: wait for
   the matching cache at launch, check for updates when the app returns to the foreground, reload itself
   (never mid-battle). Simulated release with a slow handover (WebKit): without the fix the old model
   loaded (517,260 bytes), with it the new one (517,324); a resumed app reloaded itself to the new version
   with saved data kept. The first update after this one needs the app closed once, since the running app
   still has the old update code.
