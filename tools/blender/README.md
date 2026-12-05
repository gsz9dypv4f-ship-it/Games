# Blender art pipeline

Turns a scanned (Tripo) model in `apps/chaos-clash/assets-src/models/` into a game-ready,
rigged and animated unit. The game build never needs Blender: the outputs are committed
(`apps/chaos-clash/public/models/<name>.{high,low}.glb`, `art/<name>.webp`, `manifest.json`).

## Setup (once)

Blender's Python module, headless (no GPU needed; renders use Cycles on the CPU):

```bash
python3 -m venv /opt/blender-venv
/opt/blender-venv/bin/pip install bpy numpy
```

## Make a unit

```bash
/opt/blender-venv/bin/python tools/blender/process_unit.py street-brawler
node scripts/pack-blender-models.mjs street-brawler
```

`process_unit.py` writes `tools/blender/out/<name>/` (not committed): `high.glb`, `low.glb`,
`shade.png`, `card.png`, `meta.json`. Flags: `--no-bake` (reuse the last shade map),
`--no-art` (skip the card picture).

Steps:

1. import + normalise (height 1, feet at 0, facing glTF +Z)
2. clean-up: weld split vertices, drop floating bits, outward normals, smooth shading with hard edges kept
3. skeleton (`rig.py`) + skin weights: bone heat, gaps filled from the nearest bone, smoothed, max 4 per vertex
4. keyframed clips (`anim.py`): idle, walk, attack, attackL, hit, death, deploy, with anticipation and follow-through
5. baked soft light + AO into a grey "shade" map on the model's own UVs (colours and team-colour areas untouched)
6. card picture: hero pose, three-point light plus two rims, low 3/4 angle, transparent PNG
7. high + low LODs decimated to the triangle budgets, exported with every clip

`pack-blender-models.mjs` packs the colour texture (RGB) and the shade (A) into one WebP,
quantises and meshopt-compresses the GLBs, writes the card picture as WebP and updates the
manifest (`pipeline: 'blender'`, `rig: 'skinned'`, clip table, stride, impact time).
`scripts/build-models.mjs` (the old auto-rig) skips any model the Blender pipeline owns.

## Per-model settings

`models.py`: triangle budgets, walk stride, clip style and card pose/angle/framing, plus the
skeleton: `rig: 'humanoid'` with joint heights/widths (share of the model's height), or
`rig: 'custom'` with a bone list (`[name, parent, head, tail]`) for creatures, mounts and
flyers. `boneRadius` keeps thin bones (staffs, wings) from grabbing nearby cloth.
`preview_views.py` renders front/side/top views to place custom bones; `preview_joints.py`
and `preview_anims.py` render contact sheets to check the skeleton and every clip.

The packer fits each texture into a byte budget (high 380 kB, low 150 kB, split across
materials), stepping the WebP quality down for busy textures.

## In the game

`src/render/scans.ts` bakes every clip into a bone-matrix texture at load and skins all
units of a kind in one instanced draw call (with a crossfade between clips).
`src/render/skinClips.ts` picks the clip: deploy, then the attack (wind-up timed from the
sim cooldown so the impact frame lands on the hit), hit-react, walk (locked to distance:
no foot sliding) or idle. Rendering only: the simulation is not touched.
