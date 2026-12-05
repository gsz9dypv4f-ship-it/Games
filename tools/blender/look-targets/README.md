# Arena look targets (Blender posters)

Still renders of a finished-looking battle in each arena, from the game's real battle camera. They are
approval targets only: nothing here ships in the game.

- `poster2.py <arena> [--scale 1] [--samples 64]`: round 2 (straight lanes, textured ground, modelled props).
- `poster.py`: shared helpers (Tripo model loading, team tint, river, bridges, towers, explosion, camera, lighting).
- `field.py`: round 1's ground builder, which `poster.py` still imports.

They need the unpacked Tripo GLBs in a `models/` folder next to the scripts (gltf-transform: dequantize,
meshopt decode, webp to png), and Blender's Python (`bpy` 5.x).
