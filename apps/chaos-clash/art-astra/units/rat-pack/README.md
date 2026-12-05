# Sewer Rats · ratPack

Original sculpt replacing the procedural placeholder. One game asset is one rat; use the game’s existing three-member spawn. A softened lilac-grey coat, wedge snout, giant ears, carved cheek tufts, whiskers and oversized incisors give the rat an immediate silhouette. The hood sweeps back into a tied bandana point. A long hood plus a separate broad blanket carry team colour across the top, sides and rear; eyes, face and coat never change team.

## Handoff
- `rat-pack-high.glb`: 1,024 px neutral baked atlas. `rat-pack-low.glb`: 512 px equivalent. One skinned mesh/material each; 2,999 high and 1,185 low triangles against swarm caps of 3,000 / 1,200.
- `rat-pack.blend`: packed editable source, both LODs, neutral and team-preview materials, studio lights and six named actions. High/low exports are ground-normalized to a one-unit standing height, Y-up, +Z forward.
- `rat-pack-team-mask.png`: linear coverage mask; only dye the hood and blanket. Keep all shading and seam highlights. The baked GLB atlas uses RGB for neutral paint and alpha for the shade channel; alpha is not opacity. A standalone shade atlas is also provided.
- A 17-joint rig controls the four legs, ears, jaw, hood knot, tail, head, spine and root. `idle` and `walk` loop. The walk alternates diagonal paw contacts; `attack` dips and opens the jaw into a bite; `hit` scrunches, `death` flops, `deploy` lands with a bounce. No imported gameplay logic.

## Review
Battle board and optical close-up: identical Sunny Park, native 22° camera, game scale (0.865426 units tall per rat) and three rats per side. The new art is a local preview, not deployed. Studio shows the native procedural model and new sculpt at matched scale and angles. The team proof shows cyan-blue and coral-red from opposite angles plus a bite keyframe.
