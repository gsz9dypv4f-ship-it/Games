# Arena Life · iPhone Medium evidence

The approved bakes stay intact. Sunny Park keeps its drifting river and ripple rings, adds arcing jets to the four small basins and two fluttering pennants, and sways the original tree instances around their unchanged roots. The four themed bakes get a 24 Hz lightweight painted ambient layer: a soft neon hum, placed yard steam and pennants, pulsing alien pool rings and spores, and lab control lights. Theme-specific assets sit on measured source geometry outside the playing lanes. Low and reduced-motion modes limit or skip the added motion.

[Sunny Park](sunny-native-medium.jpg) · [Neon Rooftop](neon-native-medium.jpg) · [Junkyard](junkyard-native-medium.jpg) · [Alien World](alien-native-medium.jpg) · [Lab](lab-native-medium.jpg) · [Two time-separated motion crops](scene-motion-native-crops.jpg).

## Paired measurements

Identical 390 × 845 Medium production camera and HUD, mature actual baked scenes, fixed simulation with 20 troops and six visible themed towers. Identical assets/state between samples and monotonic time. Sequential fresh browser contexts, no concurrent build or tests. Before and after each sample 24 warm frames. Render and simulation layout otherwise untouched.

| Arena | Draws (before → after) | Triangles (before → after) | JS frame submission p50 / p95 (ms) |
|---|---:|---:|---:|
| Sunny Park | 29 → 31 | 212,605 → 214,429 | 2.5 / 3.2 → 2.6 / 3.2 |
| Neon Rooftop | 41 → 42 | 182,099 → 182,119 | 2.4 / 3.0 → 2.5 / 3.5 |
| Junkyard | 23 → 24 | 178,824 → 178,844 | 2.3 / 3.1 → 2.3 / 2.9 |
| Alien World | 53 → 54 | 207,506 → 207,526 | 2.8 / 3.7 → 2.8 / 3.8 |
| Lab | 53 → 54 | 155,388 → 155,408 | 2.9 / 3.5 → 3.0 / 4.5 |

[Baseline measurements](metrics-before.json) · [New measurements](metrics-after.json). Software Chromium/SwiftShader's median rAF interval stayed at 16.7 ms. These are relative test-environment measurements, not physical iPhone FPS. The measured tree roots did not move; some crowns are partly outside the narrow battle crop by design. Neon lights were thickened only after the first native test found them too faint.

Root build and app typecheck passed. The full run passed every executed test, including 2v2 relay and arena simulations, with two model-validation suites initially unable to open a sparse-checkout file. Materialized the roster file and reran both plus the five new scene tests successfully (four suites, 14 tests). No changes to those model suites or gameplay.
