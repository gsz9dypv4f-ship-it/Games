# Reactor Rex preview verification

This original atomic reptile is a standalone GOD card. Its grounded stomp is slow and dangerous; the beam can be interrupted and deals half damage to crown towers. Both an owned Mythic and the GOD action remain usable when both are present.

## Bot balance

The final frozen baseline was tested against Void Colossus, Woolly Mammoth, Mech Titan and Junk Golem (120 games each). Every seed is paired by swapping Rex's side; the other seven cards, tower/card levels and bot seeds are the same within each pair. Test mixes average and strong opponents, levels 1 and 6, and contexts with explicit counters. Every match resolved.

| Run | Results | Win rate | Matches with deployment | Accepted casts |
| --- | --- | --- | --- | --- |
| Normal | 293 wins / 187 losses, 480 games | 61.04% | 437 | 2,246 |
| Starts with Reactor Meltdown | 118 wins / 42 losses, 160 games | 73.75% | 147 | 771 |

Held-out seeds: base `408631162` (offsets 0/60/120/180, 60 pairs per shard), holder `84220608` (offsets 0/40, 40 pairs per shard). This measures bot decks, not live-player balance. The initial, overtuned trials were not included in these final runs.

Reproduce locally: bundle `scripts/verify-reactor-balance.ts` with esbuild for Node, then pass `seed pair_offset pairs [unstoppable]`. Raw aggregate per-shard JSON is included.
