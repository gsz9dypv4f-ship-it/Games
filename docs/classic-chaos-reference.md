# Classic C.H.A.O.S. reference and isolated rules prototype

Target: the original March 2026 limited-time C.H.A.O.S. event, not the
later Draft/Legends events. The code under
`packages/chaos-core/src/prototypes/classicChaos.ts` is not wired into
production, the existing simulation, online rooms, replay or rewards.

## Source evidence

- [Supercell's March 2026 update](https://supercell.com/en/games/clashroyale/blog/release-notes/march-update-2026/):
  limited card pool; two modifier choices at each opportunity; unanswered
  selections take the left choice; selected card upgrades last the match;
  modifier tiers are Common, Rare and Epic; all cards battle at Level 11.
- [RoyaleAPI's March 6 launch report and its contemporaneous UI capture](https://royaleapi.com/blog/chaos-mode-new-march-2026#picking-mods):
  reports an eight-card deck, 50 eligible cards with three mods each, two
  choices per wave, one upgrade per card, and the clock and battle freezing
  during choices. Its capture visibly shows two choices for different cards,
  different tier colors, an elapsed progress bar and seven seconds displayed.
  That frame does **not** reveal the full choice window or exact timing.
- [Art | Clash Royale's March 10 gameplay recording](https://rutube.ru/video/40a0e43778784f3988a964636ccc0dae/)
  provides first-hand public video frames, sampled at one-second intervals.
  At about **5:41** the opening choice shows **11 seconds**; one card fades
  after selection, the dimmed field waits briefly, and at **5:46** play resumes
  at **2:56** regulation. At **3:06** the visible overtime clock reads **1:27**,
  followed at **3:07** by an Epic/Epic choice showing **11 seconds**; a cut
  prevents measurement of the resume. At about **1:00** an edited
  late-regulation choice returns to play at **0:26**. These frames corroborate
  the approximate opening, late and overtime wave locations and a paused
  playfield. The same later match against a single opponent at **6:32** shows
  an active pick, still paused at **6:40**, then resumes at **2:11** (about
  **6:41**); the next pick at **7:28** resumes at **1:26** (about **7:30**), and
  the fourth window is visible at **8:32–8:34**. At around **9:06** that match
  ends in overtime on an outer-tower crown with the King's Tower still up,
  unlike Chaos Clash's current main-tower-only overtime. The selection
  footage doesn't measure an unattended, unedited timeout or identify its
  exact opening tick.
- [March 26 competitive gameplay](https://www.youtube.com/watch?v=RAMR2Qp37cU)
  is a further footage candidate; its video stream was not inspected here.
- [Supercell's December 2026 notes](https://supercell.com/en/games/clashroyale/blog/release-notes/new-season-fight-the-holiday-spirit/):
  the later Legendary automation grants a combined modifier to the first
  upgraded card on wave four. Do not include this in the March baseline.

RoyaleAPI reports the following **displayed** countdown timestamps and tier
weights. They are useful seeds for a local prototype, not an official tick
schedule, measured default window, or proven per-offer probability model.

| Wave | Match clock shown | Common | Rare | Epic |
| --- | --- | ---: | ---: | ---: |
| 1 | Regulation 2:56 | 90% | 10% | 0% |
| 2 | Regulation 2:11 | 20% | 80% | 0% |
| 3 | Regulation 1:26 | 0% | 50% | 50% |
| 4 | Regulation 0:26 | 0% | 20% | 80% |
| 5 | Overtime 1:26, only if reached | 0% | 0% | 100% |

## Prototype and next gate

- The policy uses a supplied eligibility set, match-local picks, an explicit
  seeded random callback and an ordered pair. No player-specific ownership,
  unlock, title or currency is consulted or mutated. Tier weights above are
  isolated; the drawing method is illustrative, not extracted Supercell logic.
- Do not simply relabel Chaos Clash's live Rare/Epic/Legendary/UNSTOPPABLE
  as Common/Rare/Epic. Curate the existing original roster (including a plan
  for Titan/Rex), give each admitted card three bounded and increasingly
  impactful effects, and trial equalized battle stats without altering the
  player's collection or permanent card levels. Keep other existing modes
  and replay rules unchanged; choose final public-pool eligibility separately.
- Before implementing wave ticks, sample two unedited original matches, an
  overtime match and an ignored-choices sequence. Record opening timer and
  exact display transitions, the full decision deadline, whether early
  selection waits for the opponent, movement/elixir during the pause, and
  whether an unpicked modifier or its card can reappear. Cross-check whether
  eight cards and reported launch tower HP apply for the selected variant.
- Integrating a stopped battle clock requires a separate server-authoritative
  decision clock. Verify drop/rejoin/expiry, both sides converging after each
  window, previous replay formats, new protocol/replay version, online 1v1/2v2
  and bot/replay consistency. Package and test with the independently approved
  arena/HUD prototypes only after the reference gaps and balance gates close.

## Integration boundary: authoritative choice barrier design (not activated)

The isolated reducer in `src/prototypes/classicChoiceBarrier.ts` has two
clock axes. `worldTick` is the first not-yet-executed battle tick; it does not
change while choices are pending or on resolution. The caller supplies a
separate, monotonically advancing decision clock and duration. Seat
registration and final commands are sorted by numerical seat, a seat can only
pick once for its exact barrier and offer, and a missing pick becomes the left
option at the deadline. At equality, timeout wins: advance the trusted clock
before accepting new input. Early completion closes immediately after the
last offered seat picks. The full immutable reducer state is server-internal.

Do not wire this up by simply skipping `Simulation.step()` client-side.
`sim.tick` drives energy, timer, physics, scheduled attacks and absolute
status expiries. Lockstep currently stamps inputs and horizons relative to
that same tick, applies confirmed frames without gaps, and sends hashes at
world-tick boundaries. Freezing only the step while plays/horizons continue
would leave queued old-epoch inputs or a client stepping past the pause.

Suggested first integration slice (online first, real duration still a gate):

1. **Versioned pre-step boundary.** For the Classic ruleset only, when the
   next world tick is `T`, determine eligible offers deterministically from
   the world/replay inputs. Before simulating `T`, commit contiguous frames
   only through `T - 1` and open a room-owned barrier on `T`. Never advertise
   a confirmed horizon past it. Publish an explicit pause frame/control with
   match ID, choice epoch, `T` and deadline to the current peers. Deliver each
   player only their own offer and decision state. Clients clamp input and
   advancement at `T` after consuming all earlier frames.
2. **Reject, do not silently retime.** Play/ability commands prequeued in the
   old epoch for `T` or later are cut on the server and removed from the
   client's sent/pending UI. Acknowledge cancellation without charging
   elixir or advancing the hand. Old-epoch packets in flight cannot install
   commands or horizons in the new epoch, even if they arrive after resume.
   Rebase the new epoch's sent/confirmed horizon explicitly; old horizons
   are not promises for the new epoch. Fresh user input after resume is
   validated against the new hand, energy and world state and starts at
   `T + 1` or the agreed configured lead. Do not auto-replay a tap against
   the now-upgraded card. Confirmed actions before `T` remain untouched.
3. **Same-tick settlement.** Authenticate choice inputs to actual seats,
   advance the trusted decision clock first, and feed them to the reducer.
   On early completion or expiry, persist one ordered canonical resolution
   (seat, offer ID, selected index) batch idempotently, then append the same
   commands at world tick `T` in the first resumed confirmed frame. Only
   that batch is eligible for `T`; queue/apply it in a dedicated pre-step
   phase and then step the world once. Neither arrival order nor decision
   elapsed time belongs in the simulation hash; an offline viewer can replay
   the same batch immediately at `T` or optionally animate the pause from
   non-canonical metadata. Validate offer IDs and selections against the
   regenerated offers, not client's effect IDs. Separate epoch control
   traffic from canonical replay data rather than overloading legacy picks.
4. **Clock and liveness.** Use room authority, not device timers, to close
   the barrier. Store the decision deadline and accepted selections before
   acknowledgement; use the room alarm at expiry even with no socket input.
   Reconnect/suspend reloads the same match ID, elapsed decision clock,
   barrier and seat state; an expired barrier resolves exactly once rather
   than resetting the deadline or blocking the world indefinitely. Never
   reopen choices already committed. Disconnect/rejoin follows the existing
   match's policy; a transient missing seat can default without waiting on
   world commands, while explicit leave/terminal result takes precedence.
   Bots submit in the same reducer; 2v2 canonicalizes seats 0–3, not teams.
   Pace/security checks still validate world-tick advancement and any allowed
   elapsed decision windows separately, including bot ticket results; don't
   relax them to accommodate a pause.

Likely files for that slice:

- `packages/chaos-core/src/simTypes.ts`, `sim.ts`, `replay.ts`: additive
  ruleset ID and explicit pre-step canonical command codec/checking; preserve
  legacy code paths and historical data. Bump the gameplay/replay version only
  when actually integrating; old recordings dispatch to their existing rules
  and must still hash identically. Update pinned signed-bot version/options
  validation where applicable, never reinterpret an old ticket as Classic.
- `packages/chaos-online/src/protocol.ts`, `room.ts`, `lockstep.ts` and
  room/reconnect/pacing tests: bump wire protocol for a real rollout; test
  epochs, split frames at a barrier, apply deterministic late rejection,
  reconstruct a pending barrier on reconnect, and test stable result hashes.
  Keep unsupported clients on the explicit reload response.
- `apps/chaos-relay`: persist the pending barrier and terminal choice batch
  before publishing, attach alarms and smoke-test real rejoin/ticket behavior
  using a local Worker. Existing tournament/signed reward verification remains
  server-owned. Add application UI hooks only once this protocol is green.

No production imports, defaults, versions, schedules, rooms, or saves change
in this prototype.

## Opt-in core/replay preview slice

Base: the exact preview branch before this prototype. An explicit
`SimOptions.classicRuleset: 'classic-march-2026-preview-v1'` now exercises
Classic directly in Simulation. It is not a Battle default yet and no
HUD, relay, ticket, progress or existing playlist selects it.

The new engine draws two candidate effects from the assigned deck and
never offers a card selected earlier. The fifth wave is overtime only;
Classic disables the legacy random three-choice schedule. A separate
authority-supplied decision tick freezes world commands and timers, then
applies all picks at the suspended world tick in seat order. The inferred
11-second decision window and display-to-tick triggers are **provisional**
on this series of tests. The existing overtime winning/energy policy, level
scale, card access and existing effect balance remain unchanged. For this
slice only, existing Rare/Epic/Legendary effects are mapped to the three
Classic tiers; UNSTOPPABLE is not offered. Replace that test mapping with
an original curated Common/Rare/Epic table, equalized stats and appropriate
restricted deck policy before making Classic the new default.

Offline Classic recordings are private-format v8. Only the explicit
`playClassicPreviewReplay` entry point accepts them; legacy/default
`ReplayRunner` verification is unchanged and rejects v8. The Classic
verifier regenerates each offered pair and requires all of that tick's
canonical choices in ascending seat order. No play or ability may enter
the settlement tick, and invalid or missing picks fail verification.
Identical effective choices, including a left timeout or manual left,
have the same world replay outcome; display-only timeout metadata is not
stored. Ordinary post-resume commands are queued one tick at a time when
replaying to avoid losing them with speculative pre-barrier inputs.

Cutover targets, not changes in this branch:

- `apps/chaos-clash/src/main.ts`, `game/match.ts`, `ui/menus.ts` and
  `ui/hud.ts` (with `ui/battleHudState.ts`): make the ordinary Battle entry
  select Classic after the full gate. Show two legal offer choices, a
  decision-clock countdown and a visibly paused playfield; block inputs
  and discard in-flight taps while it is paused. Do not add a Classic
  mode tile and do not expose Legacy as an alternate playable playlist.
- `apps/chaos-clash/src/online/flow.ts`, `connection.ts` and `ranked.ts`,
  `packages/chaos-online/src/{lockstep,room,protocol}.ts`: adopt the room
  barrier/epoch contract above, including canonical acknowledgements,
  private offers, expiry/rejoin and play cancellation. The current stock
  lockstep cannot drive Classic without that change.
- `apps/chaos-relay/src/{worker,directory,publicQueue}.ts` and signed bot/
  tournament admission and verification: pin rules on issued tickets,
  make new default tickets use Classic only when replay verification
  enforces that exact format, and preserve historical rules for replay
  or still-valid issued tickets only. Do not accept v8 in existing signed
  reward paths. Verify older clients receive reload, not a silent downgrade.
- Verify version cutover, deck/eligibility and balance, ordinary and
  overtime endings, timed UI, reconnect/2v2, both browser viewports, and
  signed progression before any default switch. This preview does not
  implement those gates yet.

### Online contract fixture before changing the wire

`packages/chaos-online/src/classicRoomContract.test.ts` is a **test-only**
reference Room/replica transcript on separate real Classic simulations.
It does not instantiate a Classic production Room or change lockstep.
The reference stops confirmed horizons at `T−1`, rejects the old epoch,
restores accepted private picks and the original opening clock from a
first-wave room snapshot, and publishes one canonical settlement frame at
`T` before normal confirmed play restarts. A four-seat fixture compares
authority and peer replay bytes and hashes. Its HMAC is a **test fixture
envelope**, not the production battle-ticket or reward signature. A wrong
signature or even a fixture-signed noncanonical choice sequence is rejected.

Two separate requirements must not be confused:

- **Packet minimization:** before settlement emit only the authenticated
  seat's offer/deadline/ack; rejoin uses a private view, not a raw serialized
  room snapshot. The fixture checks this shape and matching offer ID.
- **Opponent unpredictability:** the current peer sim has the seed and decks
  and can compute opposing pairs if offer draws are derived from that shared
  state. The fixture does not hide information that a modified client can
  derive. A future room must draw from a secret server-side Classic source,
  commit to canonical per-wave offer data, and reveal the proof only after
  the deadline/early settlement if peers need to verify it. Delay placing
  offer order or the secret into the client sim or replay-start packet until
  the offer window closes. Validate choices against the authoritative offer
  before reveal; a verification replay can carry the settled data/proof
  for deterministic reproduction instead of exposing the private stream
  up front. Design for domain separation, match ID, rules version, wave,
  seat, unique offer IDs, and unambiguous serialization; local fixture HMAC
  is only a demonstration of being bound to canonical bytes.

Future Room/lockstep cutover remains a separately reviewed protocol change:
offer and resume/control frames, authenticated seat checks, explicit epoch
and horizon reset, persisted partial barrier/deadline before acknowledgement,
alarm-driven exactly-once settlement, and signed ruleset admission. Test
dropped/reordered settlement frames and stale reconnect epochs, room restart
after expiry, migration of pre-Classic tickets and accepted replays, then run
real 1v1/2v2 Worker/socket tests on the new protocol. Existing production
`PROTOCOL_VERSION`, RoomCore, LockstepClient, reward paths and v7 codec are
unchanged in this isolated proof.
