# Chaos Clash art: approval batch 01

This is an **art-only review**, not a game integration. The original Tripo source, game implementation, assets served by the app, and deployment config are unchanged. The four items below are the approval gate for the rest of the art.

| Review | Asset folder | What to look at |
| --- | --- | --- |
| Street Brawler | [units/street-brawler](units/street-brawler/) | Same Tripo character with warmer skin, saturated cyan fists and blue/red hood panels. Check the front/side/back and the battle comparison. |
| Cyber Yeti | [units/cyber-yeti](units/cyber-yeti/) | New asymmetric giant: white frost-fur, a blue face, and a single ice-tusk cyber gauntlet. Check the face and bold shoulder/backpack/gauntlet team panels at phone size. |
| Home screen | [ui/home](ui/home/) | Bright cobalt-and-gold home with an enamel finish and reusable pieces. Test the hierarchy with an arena vignette, one primary play action and persistent navigation. |
| Battle HUD | [ui/battle](ui/battle/) | Rounded cobalt HUD, rarity-framed portraits, glossy purple elixir and clean tower health. Check that the lanes, bridges and deployment tiles stay visible. |

## Unit import notes

- Use the rigged high/low GLBs directly; **do not run the original Tripo proximity autorigger on these**. +Y up in GLB, +Z front, height 1, feet at ground zero. Match display scale to the runtime battle footprint.
- Select the LOD on load for the quality setting; a low-LOD switchover should preserve the clip phase. The per-unit readmes list each embedded clip and animation timing. Crossfade on the game side and line up the impact pose with the simulation's hit event.
- Base colour is authored at neutral team colour. Apply each unit’s supplied team mask only, keeping eyes, glow and skin unchanged. When using an atlas's alpha for baked shade, sample it explicitly and keep the mesh opaque. Preview in the existing toon shader before adding any extra PBR passes.
- Review captures use the baked Sunny Park preview at `d6ca721`, its 22° phone battle camera and the unchanged runtime rings. The new meshes are display-only swaps in a local inspection scene, not a deployed integration or performance benchmark.

## UI import notes

- Reference viewport is 9:19.5 portrait, with iOS safe areas. Preserve the live game state, hit areas and accessible labels when recreating the mockups. Text and dynamic values should remain live UI, not be baked into full-screen artwork.
- Use the supplied assets as reusable pieces. Reserve glows for energy, active states, team cues and rewards. Both screen comparisons show the shipped UI, dark draft, and bright revision. Keep the world less saturated than the unit silhouettes; use thick navy outlines so bright controls stay readable on every arena.
- Do not add cards, towers, props, or other screens from this batch. The next set is a separate art-only PR.
