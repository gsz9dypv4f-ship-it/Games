# Neon Rooftop Princess · Major damage revision

**Art only; runtime integration pending.** This small follow-up replaces only the source art for the Princess tower's major damage state. Intact, chipped and rubble Princess stages, the King, all team atlases, aim logic, HP thresholds and arena rendering are unchanged.

The original major damage stage still showed a nearly intact bright, squared head and working blue optic at phone size. The revised canopy loses a full right-facing housing quadrant and sits lower on the unchanged octagonal plinth. An asymmetrically torn pale edge, dark exposed cavity, two broken non-emissive struts and a sunken inactive lens communicate the change from above. One broad surviving team-enamel panel and the original pale/gold front preserve arena and team identity. The original head pivot at authored (0, 0, 2.4) remains present.

| File | Purpose | Triangles |
|---|---|---:|
| neon-princess-major-low.glb | Phone asset, correct stage alone | 4,198 / 6,000 limit |
| neon-princess-major-high.glb | Matching authored High geometry | 5,246 / 16,000 limit |
| neon-princess-major-revision.blend | Editable stage-only source with the original palette and textures packed | — |

[Actual native Medium comparison](neon-princess-major-medium-native.jpg) · [Actual native Low comparison](neon-princess-major-low-native.jpg).

Both comparisons use a deterministic 390×845 battle viewport, 20 live troops, the same six tower positions, real renderer/HUD and unmodified approved KTX2 painted team atlas. Only a local asset response for this single Princess-major stage was substituted with a runtime-equivalent meshopt pack. The hosted site and preview runtime assets were not modified. Medium/Low both use the same Low geometry, so the High export is verified structurally rather than represented as a native High screenshot.

The unchanged chipped stage remains the baseline. Medium changed pixels from chipped to major in an identical near blue Princess ROI increase from 8.2% to 12.4%; the far red check increases from 14.5% to 18.5% (per-pixel max RGB delta >18/255; excludes the visible HP bar). This measures area changed, not a substitute for the full-frame read.
