# Chaos Clash: the eight selected cards

These are the eight picks from the Bright Toy Enamel concept sheet. The 3D assets were reconstructed after the overnight workspace rollback, so they are not byte-identical to the unpublished models. The seven non-Riftjaw card paintings use the approved concept artwork itself; Riftjaw's is a new render of its rebuilt model.

| Card | Battle signature | Visual proof |
|---|---|---|
| Riftjaw Leviathan | Tap to mark a burrow; the ground-breaking Worldsplitter erupts at the validated landing point. | [Rig and both teams](model-proof.jpg) · [Worldsplitter authored frames](worldsplitter-art-proof.jpg) |
| Pinball Punk | Starts a close-range bumper chain and picks a new target on each bounce. | [Team paint and model shapes](team-proof.jpg) |
| Grudge Gorilla | Catches an incoming projectile when ready and throws the grudge back at its source. | [Team paint and model shapes](team-proof.jpg) |
| Wrecking Duchess | A rolling wrecking ball sweeps the enemy cluster near the first impact. | [Team paint and model shapes](team-proof.jpg) |
| Mimic Muncher | A bite steals a weakened target's fighting trait for a short time. | [Team paint and model shapes](team-proof.jpg) |
| Boomerang Bakery | Its pretzel arcs out and clips foes again on the return. | [Team paint and model shapes](team-proof.jpg) |
| Floor Is Lava | Telegraphs vents before they erupt. Ground troops take the heat, flyers do not. | [Approved artwork, including 46px](approved-art-at-46px.jpg) |
| U-Turn Siren | Redirects eligible units for a short time; it does not seize towers or Mythics. | [Approved artwork, including 46px](approved-art-at-46px.jpg) |

[Finished cards at 72/58 px](portrait-framed-72-58.jpg) · [Transparent hero mattes](hero-matte-proof.jpg) · [32 new upgrades at 36/24 px](upgrade-glyphs-36-24.jpg) · [Raw model validation for the five non-Riftjaw units](validation.json).

Six deployable models each have authored High and Low variants with the same bones, team UV mask, and idle, walk, attack, hit, death and deploy clips. Riftjaw has a seventh ability clip and a separate effect atlas, loaded for games with Riftjaw in the deck. Classic mode has lightweight distinct models. The two spells use the shared particle/flipbook budget and retain readable ground telegraphs.

The [local real Cloudflare relay smoke receipt](selected-wire.json) records an old v3 connection rejected, an eight-card v4 deck accepted, and the same U-Turn Siren cast delivered to both clients. The game and relay must be released together by the reviewer. User and bot replay formats are v3; the canonical command order is still checked against the relay's simulated match.

[Both teams on the production Medium camera](both-teams-medium.jpg) · [Mimic's face before/after in the same battle pose](mimic-before-after-medium.jpg) · [Worldsplitter touch timeline](worldsplitter-touch-medium.jpg) · [390×845 production component receipt](medium-production-receipt.json). This fixed-clock Chromium fixture uses the game's View, Match, simulation, touch HUD, real Sunny Park and High battle rigs. It verifies actual render scale and interaction, not iPhone hardware frame times. Opening the ability and tapping the arena spent two elixir; the landing was at the marked point 20 ticks later, the ground target took damage and the flyer did not.

[Paired battle outcomes](balance-summary.md) · [Raw cohort/seed data](balance-summary.json) · [Mixed 53-card check](mixed-53-final.md) · [Existing 45-card regression](stock-45.md) · [Full 2v2 replay with all selected card IDs](pace-2v2-expansion.log).
