# Chaos Clash — plan for online 1v1 with friends

*Written for a beginner. Nothing here costs money unless a step clearly says so.*

> **Status (Dec 2026): built, tested and switched on** (the Cloudflare secrets are set; the relay deploys with every update to main). It uses the recommended design below: lockstep, a Cloudflare Workers + Durable Objects relay, and replay checking. The code lives in `packages/chaos-online` (rules), `apps/chaos-relay` (the server) and `apps/chaos-clash/src/online` (the game side). To switch it on, follow **[online-switch-on.md](online-switch-on.md)**: two GitHub secrets, then everything else is automatic.

## Where we are today

The battle rules live in `packages/chaos-core`. That code is plain TypeScript with no screen, no clock and no randomness from the browser. A match is fully decided by:

1. **the match options**: a random *seed*, both decks, card levels and tower levels;
2. **the list of commands** each player sent, such as "play Rocket Kid at (8, 14) on tick 412", "pick modifier B" or "use Ink Storm".

Run the same inputs again, on any phone or computer, and you get exactly the same match, frame by frame. That is tested:

- `packages/chaos-core/src/replay.test.ts` records a whole match (cards, modifiers and Mythic abilities), turns it into text, reads it back and replays it, checking the state every 5 seconds.
- It also checks that a single changed command is caught at the right moment.
- A "portability" test fails if anyone adds browser-only code, clocks, `Math.random` or maths functions that can differ between browsers (`sin`, `pow`, `hypot`…) to the battle code.

Useful pieces already in place:

| Piece | Where | What it's for online |
|---|---|---|
| `Simulation` (20 ticks per second) | `sim.ts` | the match itself, on every device or on a server |
| `sim.queue(command)` / `sim.log` | `sim.ts` | send and receive moves; log of what happened |
| `sim.hash()` | `sim.ts` | a short fingerprint of the whole game state, to spot cheating or desyncs |
| `ReplayRecorder`, `playReplay`, `encodeReplay` | `replay.ts` | save and share replays; a server can re-check a match |
| "1v1 Friends" screen with room codes | app → Friends tab | the UI, marked *Coming soon* |

## Two ways to build online play

### Option A — Lockstep (peer-to-peer style)

Both phones run the full simulation. They only send each other their **commands**: tiny messages, a few per second at most. Each command is stamped with a tick a little in the future, about 150–250 ms ahead (the "input delay"), so it reaches the other phone in time and both apply it on the same tick. Every 5 seconds, both send a state `hash()`; if the two differ, the match has desynced and gets flagged.

- **Pros:** very little network traffic; the server can be tiny (it only relays messages); our code is already built for it.
- **Cons:** a cheater can read the other player's hand and elixir, because their phone has the full state. Laggy players feel a small delay on every card played. A desync stops the match.

### Option B — Server-authoritative

A small server runs the one real `Simulation`. Phones send commands to the server, and the server sends back the state, or just the confirmed commands for the phones to replay.

- **Pros:** much harder to cheat; the server decides who won (needed for trophies that matter); a disconnecting player can rejoin.
- **Cons:** the server needs to run 20 ticks per second for every live match, so the free plans run out sooner. It's more work.

### Recommendation

Build in this order:

1. **Lockstep, with a relay server and replay checking.** It's quick to build and works on free plans. At the end of the match both phones upload their replay. The server reruns it with `playReplay` (a whole match takes about 0.1 s of CPU) and only then awards trophies. That catches "I changed my card levels" or "I sent impossible moves" cheats cheaply.
2. Move to **server-authoritative** later only if cheating becomes a real problem, or for ranked play. The same `chaos-core` package runs on the server unchanged.

## Room codes and invite links

1. Player 1 taps **Create room**. The server makes a 6-character code, such as `KX7-P2Q`, using letters and digits that are easy to read: no O/0 or I/1.
2. The app shows the code and a **Share invite** button that shares a link like `https://gsz9dypv4f-ship-it.github.io/Games/chaos-clash/?room=KX7P2Q`.
3. Player 2 opens the link, or types the code under **Join room**.
4. The server sends both players the match options: a **seed it chose**, both decks and both card levels from each player's profile.
5. The match starts on both phones at the same moment. Rooms expire after 10 minutes if nobody joins.

## Anti-cheat basics

These are cheap to do from day one:

- **The server picks the seed**, so nobody can choose a lucky one.
- **The server checks every command** with the same rules the game uses (`sim.canPlay`): enough elixir, card in hand, legal tile, ability ready. An illegal command is dropped, so both sides stay in sync.
- **State hashes every 5 seconds.** If the hashes disagree, the match is void and no trophies change.
- **End-of-match replay check:** the server replays the match before giving trophies.
- **Card levels come from the server's copy** of the profile once accounts exist. Today profiles live on the device with only a tamper *check* (not real security), so the first online version should play friend matches **without trophies**, or at equal levels.
- **Rate limits:** at most a few commands per second per player, and a few rooms per minute per device.
- Never trust the client's clock. Ticks come from the shared match start time.

## Three free hosting options

All three can relay WebSocket messages for friend matches. Free plans change, so check the current limits on each site before starting.

### 1. Cloudflare Workers + Durable Objects

One "Durable Object" per room holds both players' WebSocket connections and relays commands.

- **Pros:**
  - the free plan is generous and nothing to keep "awake";
  - servers close to players worldwide;
  - can also run `playReplay` for checking.
- **Cons:**
  - a few Cloudflare-specific ideas to learn;
  - the WebSocket "hibernation" API is needed to stay inside free limits.
- **Your steps:**
  1. Make a free Cloudflare account.
  2. Install nothing yourself: I can write the Worker code. You'd create an API token in the dashboard (My Profile → API Tokens → "Edit Cloudflare Workers" template) and add it as a GitHub secret named `CLOUDFLARE_API_TOKEN`, so GitHub Actions can deploy it.

### 2. PartyKit (built on Cloudflare)

Made exactly for "rooms" of players.

- **Pros:**
  - the simplest code, about 50 lines for a relay room;
  - a room id maps directly to our room code.
- **Cons:** another company in the middle, so the free plan's future is less certain.
- **Your steps:**
  1. Sign up with your GitHub account.
  2. Create a token.
  3. Add it as a GitHub secret.
  I do the rest.

### 3. Supabase Realtime (or Firebase Realtime Database)

Uses their "broadcast" channels to relay messages. You also get a free database for accounts later.

- **Pros:**
  - accounts, cloud saves and friend lists come almost for free later;
  - nice dashboards.
- **Cons:**
  - relay only: you can't run our simulation on their side easily, so the anti-cheat replay check would need a separate small function;
  - free projects pause after a week of no use.
- **Your steps:**
  1. Create a free project.
  2. Copy the project URL and the *anon public* key into the game's settings file. Both are meant to be public.
  3. Turn on "Realtime".

**My pick:** Cloudflare Workers + Durable Objects. It's free, fast, and it can run `chaos-core` itself for the replay check and (later) a server-authoritative mode.

## Build steps (when you say go)

1. Relay server: create/join room, forward commands, room expiry.
2. App: the Friends screen's Create/Join buttons go live; a "waiting for friend" screen; the match driven by remote commands with input delay.
3. Hash checks every 5 s, and a disconnect/reconnect screen.
4. Replay upload and server check; then friend-match results (no trophies at first).
5. Later: accounts, server-held profiles, ranked trophies, spectating (replays make that easy).
