# Sunny Park authoritative geometry lab

Isolated experiment only. Runs stock and 33×60 versions of the same core in separate Node module graphs; never edits, imports into, or configures the live browser/server entry points. Explicitly adds no online protocol, replay format, art, PWA, menu, simulation, card or bot release changes. The loader substitutes only matching arena module literals in the wide graph. Default stock code never sees it.

Run `node tools/sunny-geometry-lab/check.mjs` with Node 24+ from a normal checkout. Set `SUNNY_SEEDS=16` for paired, side-swapped starter/Titan/Rex bot timing and matchup samples. The generated expanded replay is intentionally unsuited to ordinary readers; a future shipped geometry would need version-aware old rules and explicit replay/protocol migration. An optional authenticated source stream supplies the exact base Git blobs in read-only test environments, with each JSON line containing `path` and base64 `content`.

Candidate: 29×52 → 33×60, river 25..27 → 28..32, bridges aligned with side towers at x=6.6/26.4 instead of x=5.8/23.2, river bridge width 2.4 vs 2.0, mirrored king/side towers, scaled opened lane pocket. Troop speed, ranges, energy, defenses, mechanics and bot policy remain unchanged, to expose the travel-time cost before tuning. Fits are analytic projections at measured viewport/HUD dimensions, not a real app preview or art validation. Small bot cohorts are directional only.
## Exact base checks

Measured on the exact `743db58` core Git blobs. Stock replay v7: final tick 4528, state hash `a2a3aad2`, encoded SHA-256 `fa6ae70047472beda142ab6801484bdd762aca8c69f76d33482546e4a93d0db1` regenerated and verified; the candidate deliberately diverges at tick 100. The three checked-in pre-card v5 fixtures also verified exactly on the untouched stock graph: vanilla `fa30d9aa` (tick 4321), evolution `b7e766be` (tick 4300), mirror `98792e2d` (tick 4668). This is not a claim that unrelated historical replay versions or fixtures were exhaustively run. No stock code changed.

The 33×60 graph passed 7,735 mirrored half-unit deployment checks, 4,148 valid snap destinations on the integer sample grid, six towers, the open-lane pocket gate, and all 12 side/lane/card path probes. Pilot crossing / first outbound damage (unchanged movement and range):

| Unit | Bridge exit, stock → wide | First outgoing, stock → wide |
|---|---:|---:|
| Scrap Bot | 8.00 → 10.15 s | 15.80 → 18.80 s |
| Street Brawler | 10.40 → 13.15 s | 20.40 → 24.30 s |
| Raptor Rider | 3.85 → 4.75 s | 7.15 → 8.50 s |

Full-field analytical projection: 390×845/phone camera river 21.59 → 37.86 px, bridge x spread 219.19 → 219.01 px, King span 459.85 → 465.01 px. 461×768 centered Chromebook column river 19.68 → 34.81 px, bridge x spread 228.35 → 230.48 px, King span 421.70 → 430.15 px. Fitting the expanded width generally cancels its extra world-width in screen pixels. All sampled projected ground points fit the analytic band and invert to the same world coordinates. This result is not an integrated app screenshot, real device fit or expanded arena artwork.
