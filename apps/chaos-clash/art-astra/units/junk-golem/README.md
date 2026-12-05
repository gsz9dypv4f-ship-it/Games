# Junk Golem

Ivory boiler armour and pale metal fists show the heavy silhouette above the dirt. Glowing furnace glass and over-sized enamel crest and shoulder plates make the pose and faction visible from above.

- **High / low:** 11,112 / 5,990 triangles. One packed RGBA atlas per GLB, 1024² / 512².
- **Orientation:** ground at origin, +Z forward. Match the current Sunny Park battle height of 5.362 game units.
- **Clips:** `idle`, `walk`, `attack`, `hit`, `death`, `deploy`. On a stationary building, the walk slot is a planted tracking loop; no translating the root.
- **Team:** neutral albedo, location and shade maps, plus red and blue proof atlases. Do not recolour the whole material or the fixed lights.
- **Review:** the comparison uses the current unit at the same camera, lighting and placements as the local art substitution. The close-up is an optical crop, not a resized sprite.

Blender source is packed. This package edits no runtime code.
