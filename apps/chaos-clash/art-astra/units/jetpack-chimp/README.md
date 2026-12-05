# Jetpack Chimp | Rare flyer

Original art based on the native procedural chimp with leather pilot cap, raised cyan goggles, fleece bomber jacket, pale face, scarf and yellow banana. The dark areas are limited to tiny facial marks and details: honey-caramel skin and sunlit jacket panels remain readable at phone size. Blue/red changes the large cap, jacket, sleeve trim, scarf and twin cowls. Cyan lenses, fleece, skin and yellow rocket light never take team tint.

| Asset | Geometry | Texture / skin |
|---|---:|---|
| `jetpack-chimp.high.glb` | 9,800 triangles | One embedded 1024² atlas, one 16-joint skin |
| `jetpack-chimp.low.glb` | 3,870 triangles | One embedded 512² atlas, one 16-joint skin |
| `jetpack-chimp.blend` | High and low + packed painted maps and proof scene | Blender Z-up, forward −Y |

GLBs use +Z-forward/+Y-up and one unit of vertical rest extent including jet art. The imported origin is at the lower bound, not at the hand-like soles: the feet stay visibly airborne just above it in the rest model. The gameplay proof restores the native measured 2.50555 world-unit vertical span and +1.95 hover. Preserve the game-owned ground ring and simulation. Separate joints articulate cap/head, jacket/torso, limbs and paws, 2-part scarf and twin plumes. Six clips: `idle`, `walk` (forward hover flight, paddling legs), `attack` (cartoon banana swing/lob pose), `hit`, `death` and `deploy`. Trail generation, impact effects and release timing stay runtime-owned.

The single opaque atlas packs shade in alpha. Do not interpret alpha as transparency. Three material groups reuse this atlas; no separate dynamic light, material maps, GPU particles or screen-space effect required. The fixed gold jet geometry sits far enough outboard to stay visible from the tactical camera. Cyan goggle glass and jet light may gain optional bloom on high quality; the shape and painted values still read without it. Use low LOD for a crowded phone scene.

The before/after compares the actual native high-tier rest character to both new teams at the same measured 22° battle-camera transform, hover, vertical size, and optical framing in a proof studio. The in-game runtime is unchanged. The studio team and turnaround sheets show the face, back equipment and soles more closely. No game code.
