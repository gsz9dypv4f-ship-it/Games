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
