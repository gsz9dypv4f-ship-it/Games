# Releasing the preview to the live game

## iPhone fixes release done: 2026-12-08 (fully live and checked)

**This release is finished. Astra can do her next bundled release (What's New, Trophy Road shortcut,
Classic C.H.A.O.S.).**

- What shipped: release PR #189 (merge commit `7023bab`): iPhone black models and home-screen app
  showing old models (see `docs/audit.md`, "iPhone fixes").
- The normal deploy run (48086204906) was cancelled twice: browser test shard 1/8 stalled for ~55 min
  installing Linux packages from a slow Ubuntu mirror, before any test ran. All other shards passed.
- Shard 1/8 was then run locally on the identical code (14 passed, 3 skipped by design, 0 failed), and
  with the owner's OK main was published with a quick deploy (run 48123886779: checks, relay,
  preview relay and website all passed).
- Live checks: the page carries the new build stamp; iPhone size (WebKit) and Chromebook size
  (Chromium) load with no errors and the server calls answer 200; in WebKit 35 models load with
  0 textures decoded through ImageBitmaps (the black-model cause). Relay `/health`: protocol 8.
- CI fix so this doesn't repeat: the browser-test install step now caches the downloaded system
  packages, gives up on a slow server after 15 s, caps each attempt at 6 minutes (retrying on
  archive.ubuntu.com), and stops after 20 minutes instead of hanging until the 55-minute job limit.

## Release done: 2026-12-08 (fully live and checked)

**The release is finished. Astra can now merge Titan into the preview.**

- Released from a fixed snapshot of the preview: commit `5c6fe1e` (the last audited commit, model batch 5),
  merged into `main` by the release PR #186 (merge commit `c6478ee`). Nothing added to the preview after
  `5c6fe1e` is in this release.
- Deploy run 48056398074: checks, the full browser suite (8 shards + 2v2 bad network + 2v2 four real
  clients), live relay, preview relay and website all passed.
- Live relay `/health`: `seasonPass`, `evolutions`, `cardMastery`, `tournaments`, `public2v2` all `true`.
- Live site at iPhone (390×844, WebKit) and Chromebook (1366×768, Chromium): loads with no errors, the
  server calls (`/api/me`, `/api/top`, `/api/sync`) answer 200, a bot battle starts, the new models are served.
- An old app version is answered "Chaos Clash was updated. Reload the game to keep playing online." (HTTP 426).
  The protocol is now version 7 (the "5" below was written before later changes).
- Next: Astra releases Titan herself; it gets a live audit (security, server checks, performance) once it's out.

Plain-English guide for putting what's on the preview site
(`/Games/chaos-clash-preview/`, branch `claude/pensive-lamport-ot7tjm`) live
(`/Games/chaos-clash/`, branch `main`). Nothing here runs by itself: the owner says
**"approve the preview"**, then these steps run.

## What happens when you say "approve the preview"

1. **A release pull request** goes from the preview branch into `main`. Its checks run (about 10 min).
2. **It's merged into `main`.** That starts the deploy workflow on its own:
   1. checks: type check, unit tests (including the relay on a local Cloudflare runtime), build (~5 min)
   2. the full browser test suite in 10 parallel jobs (~40 min; the slowest shard sets the pace).
      **If anything fails here, nothing is deployed** and the live game stays exactly as it is.
   3. **the relay (server) is deployed first**, then its `/health` is checked.
   4. **the website is deployed** a few minutes later: the live game and the preview copy.
3. **Checks after release** (about 15 min): open the live game on iPhone size and Chromebook size,
   play a bot battle, open a chest, check the leaderboard and friends, play an online 1v1 between
   two browsers, then report back.

All told about 1 hour 15 minutes from "approve" to "done and checked".

### What players notice

| Who | What they see |
|---|---|
| Playing offline / bot battles | Nothing at all until they next reload. Their game keeps working. |
| Opening the game after the release | The new version (the page itself is never cached, only pictures and code with version-stamped names). |
| Still on the old version while it goes live | Online features answer **"Chaos Clash was updated. Reload the game to keep playing online."** Nothing they send is applied, nothing is lost: their offline progress waits on the phone and goes up after they reload. |
| In an online 1v1/2v2 at the exact moment the relay restarts | That match ends (servers restart on deploy). **Release at a quiet time.** |

For the 3 to 6 minutes between the relay going live and the website going live, a reload still
gets the old version, so online play says "reload" until the website finishes. Offline play is fine
throughout.

## How the version switch works (the "version mismatch")

The new game and the new server speak a newer language (protocol 5, the live one speaks 3): new
cards, new rules in battles. An old app and the new server can't play together safely, so:

- **The new app says which version it is** in every server call (`cv`) and on the friends socket.
  (The old server ignores it, which is why the preview already works today.)
- **The new server refuses anything from an old app** with a friendly "reload" reply (HTTP 426,
  or a `version` error in rooms). Nothing an old app sends is applied, so no old-rules battle or
  purchase can sneak in.
- **The server goes live before the website** (the deploy workflow orders it), so a new app never
  meets an old server.
- **Offline progress survives**: both versions keep the unsent queue under the same key in the same
  format, so the new app picks it up and sends it after the reload. One exception: a battle played
  on the old version and never sent is turned down (`version`), because the server can't re-check
  it with the old rules. The rest of that queue still goes through.

### Tested how

- `apps/chaos-relay/test/version.test.ts`: the server refuses old or missing versions on every route
  (API, friends socket, rooms) and accepts the right one.
- **Upgrade rehearsal**, `scripts/release/upgrade-check.sh` (about 1 min, runs only on this machine):
  1. starts the **live** server and fills it like real players do: names, friends, migrated
     progress, two server-checked battles each, the leaderboard, plus a battle left unsent;
  2. starts the **new** server on the very same stored data and checks: names and tags, friends,
     verified trophies, leaderboard, coins, gems, XP, cards and chests are unchanged; an old app is
     told to reload and nothing it sends is applied; the unsent battle is turned down politely;
     new battles are verified and counted;
  3. **rollback**: starts the live server again on the data the new one wrote (see below).
- **Old app in a real browser** (WebKit, iPhone size) against the new server: Friends → 1v1 →
  Create room shows "Can't play online. Chaos Clash was updated. Reload the game to keep playing
  online." with no errors.

## Dry run (2026-12-07, overnight)

Everything below ran on the preview without releasing anything (`main` and the live game unchanged).

| Step | Result |
|---|---|
| Release merge preview → `main` | No conflicts any more: #151 brought `main` into the preview, so the release PR merges cleanly |
| Type check | passed |
| Unit tests | 623 passed |
| Relay tests (local Cloudflare runtime) | 48 passed, 4 skipped (by design) |
| Upgrade rehearsal (`upgrade-check.sh`) | passed: progress, friends, trophies and leaderboard kept; old app told to reload; unsent old battle turned down; rollback costs as described below |
| Full browser suite (all 120 tests, Chromium + WebKit, run here) | 87 passed, 8 failed, 25 skipped (for other projects). All 8 explained and fixed or retried, below |
| iPhone (390×844) and Chromebook (1366×768) screenshots | menus, battle and results fine, no errors |
| Security search of the built app | no `REX-` code, no keys or tokens |

The 8 failures (details in `docs/audit.md`, T4):
- **Real bug, fixed (#154):** on laptop and Chromebook screens the enemy king's health bar was hidden
  under the opponent name and crowns.
- **Tests that hadn't been updated for new UI, fixed (#155, #156):** the HUD's two ability buttons,
  and the new "Leave this match?" confirm dialog.
- **WebKit crash while troops stream in (T3), fixed in the test (#155).**
- **Slow-machine flukes:** two tests passed when re-run alone (`owned-deck`, WebKit `identity` 3/3).

Not done: the same full suite on GitHub's machines. Starting the "Test and deploy" workflow by hand
on the preview branch needs the owner's go-ahead (it would only test, never deploy, from that
branch). It runs anyway, automatically, as step 2 of the release, and **nothing is deployed unless
it passes**.

New for players in this release (beyond art and the version switch): public 2v2 matchmaking
("find a stranger", one server bot per team). It has no on/off switch and gives no trophies.

## The preview's own test server (since 2026-12-07)

The preview copy no longer talks to the live server. The deploy workflow (`relay-preview` job)
deploys the **preview branch's** relay code under a separate name, `chaos-clash-relay-preview`,
so it has its **own storage**: preview accounts, trophies, friends and progress are separate from
the live game and never mix. The live relay keeps running `main`'s code.

- The preview server switches on the new features: `SEASON_START_UTC=2026-12-07` (season pass),
  `EVOLUTION_PREVIEW=1` (evolutions), `CARD_MASTERY=1` (masteries). Its `/health` lists them.
- If the preview server fails to deploy, the live game is not affected (that job may fail on its own);
  the preview copy is then built with online play switched off.
- Every deploy from `main` also restarts the live relay, so an online match in progress at that
  moment ends. Deploy at a quiet time.

## Feature switches on the live server

The owner chose (2026-12-07) to switch the **season pass, evolutions and masteries ON** for the live
game with the release. The live `wrangler deploy` line in `.github/workflows/deploy.yml` sets the same
values as the preview server (`SEASON_START_UTC=2026-12-07`, `EVOLUTION_PREVIEW=1`, `CARD_MASTERY=1`),
so they go on when the release reaches `main`. After release, `/health` on the live relay must show
`seasonPass`, `evolutions` and `cardMastery` as `true`. Tournaments and public 2v2 are always on.

## Owner decisions (2026-12-07)

- The full browser suite does not have to pass before the release PR; it runs as part of the
  deploy from `main` (step 2.2 above), and nothing goes live if it fails.
- If something is wrong after release: **fix forward** (a quick fix on the preview branch, released
  the same way) rather than rolling back. The rollback plan below stays as the last resort.
- Public 2v2 ships as it is.
- Menus run at 60 frames a second, like battles.
- Chest and shop rewards grow gently above Lab: arenas 1-5 unchanged, then a quarter step per arena
  (`rewardArena` in `packages/chaos-core/src/economy.ts`). Arena-10 Gold: about 87 cards and
  1,090 coins (was 132 cards and 1,680).

## Release checklist

Before:
- [ ] Preview branch: all checks green on its latest commit; no open Astra PR half-merged.
- [x] `npm run typecheck`, `npm test`, relay tests (`npx vitest run --project relay`), full browser suite. (dry run 2026-12-07)
- [x] `scripts/release/upgrade-check.sh` passes. (dry run 2026-12-07)
- [ ] Preview checked by hand at iPhone (390×844) and Chromebook (1366×768) sizes: menus, bot battle,
      chest, upgrade, Rex, an online match.
- [x] Security checklist below is all ticked. (dry run 2026-12-07)
- [ ] Quiet time chosen (fewest players online).

During:
- [ ] Release PR preview → main; checks green; merge.
- [ ] Watch the deploy: checks → browser tests → relay → website. If browser tests fail: stop, fix
      on the preview branch, start again (nothing live changed).
- [ ] Relay `/health` answers; then the website job finishes.

After (within 15 min):
- [ ] Live site loads the new version (iPhone and Chromebook sizes), no console errors.
- [ ] Bot battle → result counted and trophies verified; chest opens; card upgrade works.
- [ ] Online 1v1 between two browsers; friends list and leaderboard load.
- [ ] An old-version tab shows "reload", and after a reload plays online.

## Security checklist

Everything earned is decided or re-checked by the server; the app only displays it.
- [x] Battles vs bots: the server re-runs the whole battle from the recorded taps before giving
      trophies, chests or rewards (`verifyBotMatch`, `applyOp` with `verify: true`).
- [x] Coins, gems, cards, chests, upgrades, shop, codes, quests: server-side (`applyOp`); the app's
      numbers are replaced by the server's.
- [x] Online matches: both phones' battles are re-run on the server (`ReplayRunner`); only
      matching results count.
- [x] Secret codes are stored only as hashes; no code, key or token in the repo or the built app
      (search the build for `REX-`, `key`, `token`, `secret`).
- [x] Old apps can't send anything that counts (version gate, above).
- [x] Rate limits on: account creation, API calls per IP, battle pace (a battle can't be reported
      faster than it takes to play).

## Rollback plan

**First choice: fix forward.** Most problems (a picture, a menu, a balance number) are fixed on the
preview branch and released again the same way, or with a quick deploy (below).

**Full rollback** (only if the game is badly broken for everyone):
1. On GitHub, open the release PR and press **Revert**; merge the revert PR into `main`.
2. Run the deploy workflow by hand with **quick = true** (Actions → "Test and deploy" → Run
   workflow → branch `main`). That skips the 40-minute browser tests: old server and old website
   are back in about 10 minutes.
3. Players on the new version get the old one on their next reload; until then online says reload.

What a rollback costs (measured by step 3 of the rehearsal): the old server keeps working on the
new data, and coins, gems, XP, trophies, levels, friends and the leaderboard are all kept. But it
doesn't know the new things, so the next time a player's progress is saved it **drops them**:
the 9 new cards (Reactor Rex and the other new cards), the chosen cosmetic loadout, the new
onboarding tips and quest journal. Releasing again later doesn't bring those back. That's why fixing
forward is the first choice.
