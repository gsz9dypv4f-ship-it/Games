# Turret · Brass Beacon

A playful stationary Chaos Clash building, retaining the original Tripo toy silhouette and UVs: heavy symmetrical base, two round cartoon lights, prominent cyan dome, compact helmet shell and silhouette gaps. Warmer bronze trim and a punchy mid-value sky-slate enamel shell sharpen its shape against Sunny Park. Upper side armor and the broad base panels take team colour. The dome stays cyan and the two front lights stay warm independent of team.

## Art handoff

- One original skinned mesh and one texture per LOD. 9,998 high and 3,998 low triangles beneath the existing 12k/5k building limits. The packed 1024² high and 512² low WebP textures use neutral painted RGB plus baked shade in alpha; do not treat alpha as transparency.
- The standalone grayscale mask maps the top/side armor plates and base accents only. White accepts team colour, black preserves the material colour. The normal gameplay team palette and any separate indicators stay in the renderer.
- +Y up / +Z forward in glTF; rest visible height normalized to one, feet on the origin plane. Keep the world placement stationary and use the standard gameplay footprint. No game behaviors or real-world mechanism are represented.
- The packed Blender file includes the cleaned scan, both editable reduced LODs, paint variants, preview cameras and the five-joint presentation rig. Head tracking and optional animation layers belong in the renderer; avoid world translation during this actor's walk slot.

| Clip | Frames (30 fps) | Visual intent |
| --- | ---: | --- |
| idle | 0–60 | Subtle toy head drift, stationary base. |
| walk | 0–44 | Stationary tracking sweep; never walks. Use engine target from gameplay if mapping live. |
| attack | 0–23 | Paired glowing pods briefly squash back at **frame 8**, then return. Pure animation styling. |
| hit | 0–15 | Painted module briefly rocks and settles. |
| death | 0–39 | Toy head slumps while the base stays grounded. |
| deploy | 0–25 | Drop, squash, unfold and lock to level. |

Both exports share clip timings. The before/after turnaround uses the same four angles and scale as the original artwork; the team sheet includes angles from above. These are visual QA assets, not an integrated gameplay test.

**Battle readability:** see [same-view Sunny Park phone comparison](turret-battle-before-after.jpg) and [detail](turret-battle-closeup-before-after.jpg). The baseline is the runtime-native Tripo scan, including its existing renderer tint; the right is the updated asset swapped into the same actual 22° game camera at the same two locations and unit height (~2.96 arena units). The broad blue/red shells and bright gold body are intentionally distinct from the red/blue rings. This is local art preview only.
