# Mecha Shark

Original Epic ground unit for Chaos Clash. A long pearl-cobalt shark hull sits on tracked road wheels: dorsal fin, sweeping caudal foil, toothy animated jaw, and a blunt fantasy burrow nose. Wide enamel saddle coverage, the dorsal fin and tread shrouds give blue/red a large silhouette-area cue from the battle angle. Pearl belly and fixed warm eyes, bright cyan gill vents and a small articulated engine wake carry the shark read without tinting the face by team.

- **Comparison:** `mecha-shark-turnaround.jpg` shows the exact native code-built stock shark and replacement at matched front/battle angles, with a blue rear and red breach pose.
- **Source:** `mecha-shark.blend` includes both editable LODs, packed proof and neutral maps, 12-joint rig, NLA motions, and studio light/camera set. Low LOD starts hidden.
- **Runtime:** `mecha-shark-high.glb` (9,980 triangles) and `mecha-shark-low.glb` (3,968) meet the troop caps of 10,000 / 4,000. One-unit height, grounded tread origin, +Z forward in glTF, one packed RGBA atlas at 1024² / 512². Shade alpha is a directional paint pass, not a separate normal or roughness texture.
- **Motion:** Six 30 fps clips: `idle`, `walk` (ground tread drive and tail movement), `attack` (wide jaw then chomp), `hit`, `death`, `deploy` (treads rise through the ground with a short wake and opening bite). Only the materials and motion are supplied. The existing game determines where it burrows or emerges, and handles damage and targeting.
- **Livery:** For a proof, use `mecha-shark-team-blue-proof.png` or `mecha-shark-team-red-proof.png` (sRGB, no Y flip; material multiplier white) on the material named with `team_tint`. Use the corresponding neutral atlas and `mecha-shark-team-mask.png` for dynamic team tinting.
