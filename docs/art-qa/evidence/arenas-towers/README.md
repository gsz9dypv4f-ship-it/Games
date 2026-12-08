# QA · Five arenas, ten themed towers, forty damage models

**Local review only.** 390×845 CSS pixels, DPR 1, real battle camera and game HUD; no production edits made for this review. Great means the design/role reads at battle size as well as in detail. OK means it mounts and the game remains playable, but the noted art difference is worth improving. No Fixed/Reverted status is claimed.

## Provenance and method

- **Preview branch at audit:** claude/pensive-lamport-ot7tjm resolved to 041d0192957c1066a0762ab99eb3ae46e79c2d38 via upstream read. That is Git source, not deployment proof. Baked arenas and themed towers are in preview source; these shots are **not** captures of the hosted GitHub Pages preview and don't prove what has deployed there.
- **Unmerged local render reviewed:** ChaosNightArenas at published PR [#104](https://github.com/gsz9dypv4f-ship-it/Games/pull/104) head 20edf0febd30351235e08e1840382bd4ebdcb631. The earlier isolated A/B captures recorded the previous commit pointer 76b3698… before the rebase; all ten recorded renderer file SHA-256s matched the actual tested checkout, and the full arena packs match. The baseline capture pointer was 06d69e7… with identical baked pack bytes. The current tower-damage fixture records the exact current local HEAD and hashes independently.
- **Approved ground look:** f5df5ed218baca37de8895cd1129465047b30cf4 (#83), five shipped Blender portrait targets. Separate current towers override the older towers visible in those environment shots; the environment references are not a source for grading newer towers.
- **Approved tower art:** a876fa5e3d11bf7e889364a4cc1631a16d2158f9 (#90) → preview tower pack commit 65f98d18baf30140f3d8dd7a677fb2ba4895fb04 (#95); inspected earlier approved/current Medium sheets for all five, then graded towers on their actual arena backdrops.
- **Busy evidence:** identical deterministic 20-troop state and six towers; 22° actual battle lens with shipped tray and HUD. The tower fixture requests native variants for 100%, 60%, 24%, and then 0% after the full collapse, and checks every scene node's reported stage, role and asset tier. No procedural fallback passes its gate. This is deterministic QA, not a played or online match.
- Pack verification: [arena tier audit](arena-packs.csv), [80 tower pack entries with source and packed digests](tower-packs.csv). Every runtime tower mesh has the expected packed triangle/byte count inside its role budget and a matching original Git source SHA; texture headers verified the tier sizes. All 40 distinct assets exist in both geometry LODs. High geometry is byte/mesh verified, not a separate High screenshot sign-off.

## Arena grades, 390×845 Medium and 20 troops

[Sunny / Neon / Junkyard approved → current](arena-approved-vs-busy-1.jpg) · [Alien / Lab approved → current](arena-approved-vs-busy-2.jpg) · [All five current busy frames](five-arena-native-medium-20troops.jpg)

| Arena | Grade | Review at play scale | Targeted improvement |
|---|---|---|---|
| Sunny Park | Great | Closest to approval. Rounded foliage, earthy paths and blue crossing separate the grass, map boundaries and figures. Fountains stay ornament rather than a combat flare. The cool blue foreground figures still separate without a backdrop colour change. | Keep the current balance; avoid stronger vegetation motion or a louder foreground. |
| Neon Rooftop | OK | Night Circuit, staircase and magenta cross-lane still match the approved palette. Added actor fill helps upper shapes, but the tiled central floor and brighter purple lane are close to small violet/red/blue troop midtones; outlines rescue them only at fairly short reading distance. No request to make a night arena literally daylight. | P1: flatten only the purple playfield micro-pattern and ease side-lane magenta intensity, or isolate a modest daylight-like fill on small actors. Keep perimeter sign and stairs unchanged; retest cross-lane fighter clarity. |
| Junkyard | Great | Warm yard floor versus neutral lane and teal river matches the major silhouette and hue hierarchy. Crane and teal salvage shape stay in the background; the shipped card tray naturally hides part of the foreground loader. Most troops read immediately on the quieter dirt. | Keep terrain. Address the blue Princess's grey-lane overlap at the tower's outline or paint rather than brighten the whole scene. |
| Alien World | OK | Approved purple basalt, chartreuse river and mineral pools are all recognisable. Front lagoon detail is naturally cropped by the HUD. Cooler Princess feet and darker small units can merge with dark field and lilac lanes; the bright river draws the eye away from the smallest actors. | P1: preserve acid river hue, slightly reduce its strongest centre/foam highlight; use a brighter clean blue/ivory edge on the small low-LOD towers. Check both teams against the central dark ground. |
| Lab | OK | Cream lanes, teal coolant and yellow hazard tape are faithfully distinct as map boundaries. Blue units and blue machinery live in the same teal value family, while worn tiles add busy noise around the river fight. Foreground hologram is correctly down-weighted by the HUD. | P1: lower the central teal plate texture contrast locally; restore clean light enamel edges on small blue pieces rather than lifting all in-world cyan lighting. |

## Own render performance, busy Medium (existing isolated matched run)

| Arena | Draws pre → #104 | Triangles pre → #104 | JS frame total p50 / p95 ms pre → #104 |
|---|---:|---:|---:|
| Sunny | 29 → 31 | 212,605 → 214,429 | 2.50 / 3.20 → 2.60 / 3.20 |
| Neon | 41 → 42 | 182,099 → 182,119 | 2.40 / 3.00 → 2.50 / 3.50 |
| Junkyard | 23 → 24 | 178,824 → 178,844 | 2.30 / 3.10 → 2.30 / 2.90 |
| Alien | 53 → 54 | 207,506 → 207,526 | 2.80 / 3.70 → 2.80 / 3.80 |
| Lab | 53 → 54 | 155,388 → 155,408 | 2.90 / 3.50 → 3.00 / 4.50 |

Static Low and Medium arena GLBs are the **same**; Low saves lighting texture pixels/download and limits or skips the new life layer. Medium uses 1,024×2,048 inner and 1,024×1,024 outer lighting, Low 512×1,024 and 512×512. Both take 512² KTX2 tower paint and low tower meshes. Sunny has separate optional instance LOD assets, audited separately in the CSV. Draw/triangle values are rendered scene submissions, not a texture byte or actor-only count. JS frame total above includes scenery and presentation calculation plus graphics submission, not hardware GPU completion. 24+24 measured desktop Chromium/SwiftShader samples on fixed scene; software rAF median 16.7 ms but p95 varied heavily, so **no iPhone hardware FPS, thermals, sustained power or real-network latency claim**. Lab's +1.0 ms p95 is a profiling lead only, not an iPhone regression verdict. Alien static geometry is 95,475 triangles vs 44–57k for the other arena packs; measure on actual hardware before chasing effects or simplifying silhouettes.

## Tower grading: 40 distinct native states

Physical mounting is verified; grades here assess readable visual differences, not thresholds or spell balance. All current Medium state proofs include full phone frames; lower crops are secondary. [Full per-stage reasons CSV](tower-status.csv) · [Reproducible raster delta checks](tower-raster-deltas.csv).

| Arena / role | Overall | Intact | Chipped | Major | Rubble |
|---|---|---|---|---|---|
| [Sunny King](damage-sunny-medium.jpg) | Great | Great | OK | Great | Great |
| [Sunny Princess](damage-sunny-medium.jpg) | Great | Great | OK | Great | Great |
| [Neon King](damage-neon-medium.jpg) | Great | Great | OK | OK | Great |
| [Neon Princess](damage-neon-medium.jpg) | OK | OK | OK | OK | Great |
| [Junkyard King](damage-junkyard-medium.jpg) | Great | Great | OK | Great | Great |
| [Junkyard Princess](damage-junkyard-medium.jpg) | OK | OK | OK | OK | OK |
| [Alien King](damage-alien-medium.jpg) | Great | Great | OK | OK | Great |
| [Alien Princess](damage-alien-medium.jpg) | OK | OK | OK | OK | OK |
| [Lab King](damage-lab-medium.jpg) | Great | Great | OK | Great | Great |
| [Lab Princess](damage-lab-medium.jpg) | OK | OK | OK | OK | OK |

### Highest-priority follow-ups

1. **Major damage readability, P1:** Alien Princess/King and Neon Princess/King first; a missing crown/head section needs an obvious, asymmetric silhouette cut and dead/deformed top lighting. Use Sunny Major and Lab King Major as references. Normal crop checks made the gap measurable: Alien Princess changed just 2.5% of its fixed near-tower ROI from chipped to major; Neon Princess 8.2%; Sunny Princess 24.1%. The metric counts RGB shifts larger than 18/255 in the exact same fixed rectangle, outside the HUD bar; it is not a score or exact mesh area.
2. **Chipped cue, P2:** Every theme’s minor damage is too small from the battle camera (0.2–2.0% changed ROI in these Medium fixtures). One inexpensive, well-lit dark fracture plane and pale exposed inner edge at the top/front, not a collection of hairline marks. Keep the chip smaller than major; colour alone is not enough.
3. **Cool team vs lane, P2:** Target Junkyard, Alien and Lab Princess façades and rubble outlines on Low/Medium. Pale neutral/cobalt bands or one ink contact rim at the tower, not global brightness or extra full-mesh shells. Validate at the same native scale on both red and blue.
4. **Small-unit scene hierarchy, P2:** Quiet centre tile breakup on Neon and Lab only; damp Alien river’s flashiest live glints without changing the signature chartreuse route. Re-run busy on-device capture before optimizing one of the bakes or promising a frame rate.

## Low and Medium runtime cross-check complete

40 native state captures (five arenas × two modes × four damage phases), with two kings and four princesses in each phase and 20 actual troops at unchanged positions. All five terrains use their requested baked texture files via observed browser responses, and **both requested modes** load the same actual Low tower pack (8 stage GLBs for the active arena, no High stage requests). No stage or terrain silently fell back. Low preserved the authored silhouettes on all five; the remaining chipped-vs-intact and thin small-blue-tower issues are shared because the model LOD is the same, not a Low-only failure. Low quieted the added themed ambiance; Sunny retained only the small flag group among the optional named jet/flag overlays. [Observed assets and per-frame counters](observed-tier-selection.csv) · [native metadata](damage-metrics-medium-low.json).

Native Low full-frame sheets: [Sunny](damage-sunny-low.jpg) · [Neon](damage-neon-low.jpg) · [Junkyard](damage-junkyard-low.jpg) · [Alien](damage-alien-low.jpg) · [Lab](damage-lab-low.jpg). The per-frame counters are a structural spot check, not a timing benchmark.
