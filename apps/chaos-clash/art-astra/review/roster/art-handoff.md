# Roster art handoff

This is the art packet, not a gameplay implementation. Use the selected asset manifest for the approved and clearly improved variants. Entries marked stock keep their current in-game art, including for the card portraits.

## Use the authored scale and slots

- GLB is Y-up, +Z forward. Scale the model to current visual scale, not collision footprint. Keep the model and ground ring as separate objects. Flyers have gameplay hover offsets supplied by the existing unit renderer; don't bake that second offset into the root.
- Only upper body/device panels marked in the team map are dyed. Keep the luminance of the painted panel and the baked shade while tinting. Neutral GLBs are intentional. The two proof atlases convey target colors and are references, not two mandatory runtime downloads. Keep eyes, natural body surfaces and the separate effect emission undecorated.
- High/low choose the matching 1024/512 embedded atlas and preserve rig/clip timing. Avoid loading the Blender files, reviews, or proofs in battle. Use the compact GLB tier according to the existing game settings. The inverted-hull outline sits in the renderer; omit it from isolated glows.
- Every model carries idle, walk, attack, hit, death and deploy. Walk means flap/hover for flyers and stationary track for most buildings. Any extra clip (such as reflect, ability or alternate) is strictly optional visual art. Map action selection to existing simulation events; no event needs to be added for these assets.
- Individual readmes document optional pose/effect cues (Phoenix egg, Snowball Roller independent ball, etc.). Where a pack includes more than the two LOD GLBs, bring in an optional prop only if the current visual needs it.

## Review at the actual camera

The photos show local art substitutions over the baked Sunny Park arena, with matched current and target placements. Review both sides at phone scale and use the larger paired images to inspect face, team paint, outlines and effects. Spot-check dark arenas during integration. Leave the model scale alone unless a comparison supports the change.

This folder contains art and documentation only; it does not change the runtime, balance or deployment.
