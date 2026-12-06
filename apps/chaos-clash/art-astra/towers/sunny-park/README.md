# Sunny Park towers

A sunny limestone citadel and a smaller garden sentry, based on the stepped bodies and crown/turret silhouettes in the approved Sunny Park look target and the current Tripo towers. The king has a gold crown and wide blue or coral roof. The princess has a low collar and lit toy-like sentry head. Cream faces catch the sun; bronze and gold details stay small so they don't compete with faction colours.

- [Before/after and both team colours](sunny-tower-before-after.jpg)
- [All six towers staged in the approved Sunny Park scene](sunny-towers-in-arena.jpg)
- [All four damage states](sunny-tower-four-states.jpg)
- [Geometry and texture counts](asset-stats.json)
- [Matched camera settings](camera-review.json)
- [Packed Blender source](sunny-park-towers.blend)

## Exports

Each role has intact, chipped, major and rubble at high and low detail: sunny-ROLE-STATE-LOD.glb. The chipped state keeps the full-height silhouette but loses trim and shows a fracture and nearby chips. Major damage removes the top, opens the sidewall and leaves a fallen enamel shard. Rubble is a low broken stump with large scattered blocks and a recognizable roof fragment.

All states share the same ground pivot, front axis and scale. Blender +Z is up and forward is −Y; exported glTF +Y is up and forward is +Z. Intact exports are normalized to height 1.0. Scale the entire king asset to **6.0047 arena units** and the princess to **3.9956**. Do not normalize damaged states separately. The high/low exports are independent static meshes. The intact/chipped roots contain an optional FX_SOCKET_ABSTRACT marker; it is not a new emitter, animation or rule. The Blender source stages the king at its live scale for review. Hidden collections retain all other editable states.

At the original Sunny Park layout, the allied king is at Blender (0, −21.25), and the princess towers at (±8.70, −15.80); red placements mirror Y and turn 180°. The comparisons use the real 22° game camera pose and a tighter optical crop, with the same location and crop per role across all states. The preview floor is a simple sandstone stand-in, not a replacement arena.

## Mobile budget and team colour

Each state has **one opaque 1024² atlas** at high and **one opaque 512² atlas** at low, one mesh primitive, one material, and no animated skeleton. A shared atlas is repeated in each self-contained GLB; at integration, cache one atlas per active LOD and reuse it across six instances. The supplied grayscale mask marks exactly the enamel tiles; all other tiles are fixed. The blue and red atlas files are optional precoloured previews and drop-in alternatives, not concurrent texture requirements. Reference assets use sRGB PNG; compress or transcode to the game's accepted mobile texture format at integration.

Painted cavity values and edge highlights carry the stone detail without a normal map. The bright palette is designed for the arena's baked lighting and a cheap contact shadow rather than per-tower lights, bloom or transparency. Keep alternate damage meshes cached off the render path until needed.

| Role | Intact high / low | Highest state high / low | Budget high / low |
| --- | ---: | ---: | ---: |
| King | 6,212 / 3,852 | 6,444 / 3,944 | 18,000 / 7,000 |
| Princess | 5,660 / 3,292 | 6,000 / 3,480 | 16,000 / 6,000 |

Art only. Nothing was integrated, deployed or merged.
