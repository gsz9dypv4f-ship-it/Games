# Titan

Titan is a unique 9-elixir GOD troop. His base melee punch deals 350 damage and his base health is 6,450 (Reactor Rex: 7,000). A deck can hold at most one GOD card.

**The Snap** costs 3 elixir and spends one attempt per deploy. Titan plants his feet for 30 simulation ticks (1.5 seconds). Freeze, stun or death cancels the cast, even on the release tick; there is no refund. On success every other living troop is erased on both sides, including flying troops, allied units, and other Titans in 2v2. Towers and buildings do not take Snap damage. Erasure neither triggers death abilities nor spawns replacement bodies. When simultaneous casts finish on the same tick, the first entity in deterministic order resolves and erases the other caster. The living troop state changes immediately, while the client displays the fading ash separately.

- **Rare, Gauntlet Plating:** +12% health.
- **Epic, Astral Guard:** 500 HP shield on deployment.
- **Legendary, Aftershock:** punches stagger nearby ground troops.
- **UNSTOPPABLE, Last One Standing:** 1,100 HP shield after a completed Snap, not during the wind-up.

The Chaos Chest has an independent 0.5% Titan roll, with no Titan odds in other chest types. Reactor Rex and normal cards retain their rolls. The one-time code is in the salted registry; its plaintext is intentionally not documented. Replay 7, relay protocol 8 and signed bot-match rules 6 are the first versions that include Titan. Earlier supported historical replays without Titan remain playable.

## Balance

480 equal-level, equal-skill strong-bot matches, seed 815026, swapping Titan for the most expensive troop on one side. Both sides used top-arena decks with Titan's side alternated. Defenders could time Freeze Pulse to interrupt the wind-up. Titan's decks won **301/480 (62.7%)**, with 981 completed Snaps from 1,106 attempts and 1,253 deployments. This is a bot benchmark, not a prediction of human win rate.

## Art and source intake

The art prototype uses an adapted [Blender Studio CC0 anatomy
head](https://www.blender.org/download/demo-files/#assets) with original
warrior armour and gauntlet. It is not a downloadable Marvel asset. Both
LODs retain the existing 22-joint rig, clip timing, animated Snap socket
and team paint, and use standard PNG atlases with Meshopt geometry. The
prototype must pass visual review before release. See
[sources and rebuild](../scripts/dev/titan-art-prototype/README.md). The
original low-cost model remains the fallback. A replacement private
`apps/chaos-clash/assets-src/models/titan.glb` can be packed without changing
any gameplay, replay, reward or relay rules.
