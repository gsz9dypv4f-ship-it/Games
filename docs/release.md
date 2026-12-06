# Releasing the preview to the live game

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

## Release checklist

Before:
- [ ] Preview branch: all checks green on its latest commit; no open Astra PR half-merged.
- [ ] `npm run typecheck`, `npm test`, relay tests (`npx vitest run --project relay`), full browser suite.
- [ ] `scripts/release/upgrade-check.sh` passes.
- [ ] Preview checked by hand at iPhone (390×844) and Chromebook (1366×768) sizes: menus, bot battle,
      chest, upgrade, Rex, an online match.
- [ ] Security checklist below is all ticked.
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
- [ ] Battles vs bots: the server re-runs the whole battle from the recorded taps before giving
      trophies, chests or rewards (`verifyBotMatch`, `applyOp` with `verify: true`).
- [ ] Coins, gems, cards, chests, upgrades, shop, codes, quests: server-side (`applyOp`); the app's
      numbers are replaced by the server's.
- [ ] Online matches: both phones' battles are re-run on the server (`ReplayRunner`); only
      matching results count.
- [ ] Secret codes are stored only as hashes; no code, key or token in the repo or the built app
      (search the build for `REX-`, `key`, `token`, `secret`).
- [ ] Old apps can't send anything that counts (version gate, above).
- [ ] Rate limits on: account creation, API calls per IP, battle pace (a battle can't be reported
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
