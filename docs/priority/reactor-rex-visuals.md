# Reactor Rex visual asset

The original upload remains outside the repository. The packaged game assets are the two
`public/models/reactor-rex.*.glb` files plus the framed and transparent card images. They keep
the card id, rules, stats, reward data and replay format unchanged.

## Runtime contract

- LODs share a skeleton, seven named clips and unit footprint. High uses 14,950 triangles;
  Low uses 5,246. The opt-in shader reads the colour, normal and packed
  occlusion/roughness/metalness textures along with a separate faction mask.
- For the exact scan, `rexJawSocket` denotes the normalized bind-space muzzle, transformed
  with the same sampled bone rows and world matrix as the visible unit. The beam aims at
  the unchanged simulation endpoint. A model with no compatible socket uses the normal fallback.
- `rexTailTurn` opts a compatible tail chain into alternate tightly curled turn poses.
  Only presentation chooses these poses, and core simulation is never read back from rendering.

An alternate visual source must be packed to the same mobile budget, with the socket and tail
opt-ins enabled only if the rig supports them. Do not add a source upload to this repository.
