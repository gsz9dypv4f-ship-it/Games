# Neon Rooftop · Night Circuit towers

Two original alternate towers for the approved rooftop arena. Pearl-lilac toy enamel reads in the approved violet night, warm amber trims separate levels, and fixed cyan signage and roof inserts echo the arena’s illuminated access ways. Wide blue/red shoulder sections and roofs stay legible even when the front face is turned away. The king is a stepped ring-crown power monument with two side pennants; the smaller princess is a single-pedestal optic kiosk with a compact swivel-head silhouette.

## Deliverables and placement

- `neon-rooftop-towers.blend` is self-contained with sixteen labeled geometry collections and a separate preview studio. The initial view is the neutral intact king; turn on one collection at a time for edits.
- `neon-{king,princess}-{intact,chipped,major,rubble}-{high,low}.glb` gives drop-in candidates for each mesh tier and health appearance. Original low role is called `side` in game data; “princess” is the matching art label. Expected art-only states are hairline breaks and a discolored patch, broken crown/head/armor with exposed light, then collapsed low wreckage.
- **Do not multiply by tower height twice.** GLBs are authored in local model units (4.4 king intact / 3.1 princess intact), not normalized scan units. Use the existing local-to-world tower scale; exact native presentation heights for a full-radius tower are 6.0047 and 3.9956 world units. World proof centers in Blender: blue king (0, −21.25), blue princess (−8.70, −15.80), other lane mirrored across x, opponent across y. Local Y-up glTF, forward +Z, body/base grounded at zero. All stages share origin and are not rescaled when damaged.
- Body and moving parts are named for clear integration: king `body` and separate decorative `ring` pivot at local height 3.93; princess `base` and `head` pivot at local height 2.40. Rubble contains only the grounded main piece. No health, aim, timing, projectiles or collision rules are changed.
- Shared per-theme neutral atlas and aligned binary team mask. RGBA shade atlas has neutral color in RGB and painted shading in alpha; it is not runtime transparency. Every GLB embeds one 1024² high or 512² low RGBA atlas, shared across fixed-color, cyan-glow and `team_tint` primitives. Red/blue atlases are proofs, not additional required textures. Keep warm antique brass and cool cyan unchanged on both sides. No live shadows, floor light or expensive bloom is necessary.
- King caps 18,000/7,000 triangles; princess caps 16,000/6,000. Damage stages are independent meshes, not layers to add on top of intact. Use the existing damage lifecycle.

## Review

`neon-*-battle-before-after.jpg` uses the real 22° portrait battle transform, native placement/yaw and an optical crop; the left side is the exact optimized Tripo runtime geometry with its original diffuse atlas. The neutral pre-existing scan has no separate blue material. New tower shows the replacement’s blue-team proof under the same lights. `neon-*-studio-before-after.jpg` compares matching low-angle views. The team/four-state sheets show the authored blue and red cosmetics with the same angle per role.

| Variant | King high / low tris | Princess high / low tris |
|---|---:|---:|
| Intact | 10,736 / 6,968 | 6,754 / 4,730 |
| Chipped | 10,936 / 6,968 | 6,954 / 4,894 |
| Major | 9,430 / 6,968 | 6,604 / 4,812 |
| Rubble | 2,154 / 1,834 | 1,602 / 1,370 |
