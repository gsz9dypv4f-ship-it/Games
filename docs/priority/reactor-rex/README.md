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

## Art and audio

The user reference was a 4-second turntable. The original creature preserves the heavy stance and tail motion while using its own angular slate-scaled head, vent-like electrical fins and team-coloured scutes. The renderer streams whichever LOD the match needs. High/Low are 13,162/5,758 triangles and 751,660/399,572 bytes, with the same rig and seven named animation clips. The 390×845 and 1366×768 shots are viewport tests, not physical-device frame-rate measurements.

Roar, stomp, charge and sustained beam cues were synthesized for this build, with no samples from the supplied video or an external library. Audio decodes lazily only for matches with Reactor Rex. See `apps/chaos-clash/docs/reactor-renderer.md` for the local, ignored import route.
