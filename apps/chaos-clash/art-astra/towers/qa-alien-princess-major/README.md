# Alien World Princess · Major damage revision

**Art only; runtime integration pending.** This follow-up changes the Princess tower's major damage state only. The artistic source convention is **severe**; the runtime stage it would eventually populate is **major**. Intact, chipped and rubble states, the King tower, navigation, team atlases, HP thresholds and all renderer logic are unchanged.

The old major stage left the turret, top silhouette and working mint optic nearly intact at play size. The revised top has a full asymmetrical crown sector missing, a low inactive basalt optic stump, a midnight cavity, and two pale angled struts over the chipped ivory fracture. The lower broad team-enamel ring and architectural base are retained. The existing turret articulation pivot and intact-normalized anchor have not moved.

| File | Purpose | Triangles |
|---|---|---:|
| princess-severe.low.glb | Phone / low geometry | 2,854 / 6,000 cap |
| princess-severe.high.glb | Corresponding High geometry export | 4,352 / 16,000 cap |
| alien-princess-major-revision.blend | Editable source with the original 512/1024 atlases packed | — |

[Matched native Medium phone comparison](alien-princess-major-medium-native.jpg), actual 390×845 live renderer with 20 troops and the shipped HUD. Same camera matrix, FOV, frozen simulation and tower positions. The only substituted request was the local Meshopt preview for this Princess major variant, which reused the current red/blue tower atlas; no code, shipped runtime files or deployed preview were changed. Both 2 Kings and all 4 Princess towers still selected the correct native stage at 100%, 60%, 24% and 0%. No physical iPhone or High viewport was measured.

At the original display scale, the rendered body and colour still read as the same tower; the pale torn side and missing mint emitter now separate this damage level from chipped. In fixed tower crops, the chipped→major area changed grew from 2.5% to 15.1% (near blue) and 3.8% to 16.5% (far red), at >18/255 RGB delta per pixel. Crops do not include the HP bar; metric is secondary to the full-frame comparison.
