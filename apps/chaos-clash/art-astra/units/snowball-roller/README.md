# Snowball Roller

Original Epic winter scout for Chaos Clash. A pale blue goblin in a knitted toque and thick parka runs atop a shaped, powder-white snowball, with little pieces of picked-up debris and pale ice in the snow. Two broad, bound, crossing team-colour blankets turn with the ball: blue or red remains visible through the whole roll, without replacing the bright snow or changing the goblin's mint skin and eyes.

- **Proofs:** `snowball-roller-turnaround.jpg` shows stock and replacement at matching studio angles with both team colours; `snowball-roller-camera-proof.jpg` compares stock, blue replacement and red replacement under the actual game-camera angle/FOV and the same fixed optical crop, at the stock base spawn height.
- **Source:** `snowball-roller.blend` packs both editable LODs, proof/neutral maps, 16 skinned joints, six clips and studio cameras. The full game camera is referenced as a cropped proof camera; low LOD is hidden by default.
- **Runtime:** High **9,970** / low **3,959** triangles. GLBs use one-unit grounded height, +Z forward, 1024² / 512² embedded RGBA atlases, and no separate metallic or roughness textures. Optional shade alpha holds an authored directional paint pass.
- **Clips:** `idle`, `walk` (rolling sphere, separate rider run cycle), `attack`, `hit`, `death`, `deploy`; keyed at 30 fps. Positioning, growth, collision, unit target type and combat timing remain in the game. Before/after proof uses the base, not grown, scale.
- **Team preview:** In Three.js, swap `snowball-roller-team-blue-proof.png` or `snowball-roller-team-red-proof.png` on the material prefixed `team_tint` (sRGB, `flipY = false`, white material multiplier). Neutral team material and `snowball-roller-team-mask.png` are available for dynamic tinting.
