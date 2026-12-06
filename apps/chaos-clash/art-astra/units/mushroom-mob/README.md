# Mushroom Mob

Keep the recognisable spotted mushroom at phone size. The updated model has a squat rounded cap, **seven large fixed ivory-white spots**, a pale scalloped under-rim with shallow gills, a warm cream stem and honey boots. The cap turns tomato red or cobalt by faction; the mask cannot recolour the spots. The spots are painted on the actual cap surface, not floating or embedded sphere pieces. One asset is one mushroom; the existing unit spawns six.

- **Models:** `mushroom-mob-high.glb` and `mushroom-mob-low.glb`: 2,790 / 1,190 triangles, one opaque skinned mesh and one 1,024² / 512² RGBA WebP atlas each (approximately 212 / 132 KiB for the full GLBs). Ground-normalized with +Z forward. At game scale each mushroom is 1.086 units high; cap width is approximately 0.93 of the normalized standing height, with a slightly broader, rounded cut.
- **Source:** `mushroom-mob.blend` is packed and editable, with the nine-joint rig, two LOD meshes, shade, albedo and team-mask guides.
- **Clips:** `idle`, `walk`, `attack`, `hit`, `death`, `deploy`; attack uses the existing cap-led headbutt timing. The game owns deployment count and movement.
- **Colour:** albedo PNG is the neutral colour source, shade uses alpha rather than transparency, team mask is white where tint applies. Blue and red proof atlases show the actual mask result. Do not multiply team tint across the full mesh; it would ruin the white spots.
- **Proof:** `mushroom-mob-battle-closeup-before-after.jpg` compares the exact 22° Sunny Park camera with matched native formations and the game outline. `mushroom-mob-phone-before-after.jpg` compares the full 390×845 portrait plus 4× views of the genuine phone-size pixels for each team (no optical zoom in that sheet). The facing-camera comparison turns both groups to reveal cream gills, feet and eyes; the studio comparison shows the same details on individual models under matched lighting.

Art-only local preview; not integrated or deployed.
