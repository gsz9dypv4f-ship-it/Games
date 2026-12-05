# Mushroom Mob

Short cream stems and oversized eye sockets keep the faces distinct. Almost the whole upper mushroom cap takes the faction colour; the pale freckles do not change. Clone the asset for each member of the group.

- **High / low:** 2,980 / 1,190 triangles. One packed RGBA atlas per GLB, 1024² / 512².
- **Orientation:** ground at origin, +Z forward. Match the current Sunny Park battle height of 1.086 game units.
- **Clips:** `idle`, `walk`, `attack`, `hit`, `death`, `deploy`. On a stationary building, the walk slot is a planted tracking loop; no translating the root.
- **Team:** neutral albedo, location and shade maps, plus red and blue proof atlases. Do not recolour the whole material or the fixed lights.
- **Review:** the comparison uses the current unit at the same camera, lighting and placements as the local art substitution. The close-up is an optical crop, not a resized sprite.

Blender source is packed. This package edits no runtime code.
