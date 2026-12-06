# WebKit battle-entry freeze

At Medium in a 390×845 Playwright iPhone viewport, the longest visible-battle frame was **7,132 ms before** and **530 ms after**. It fell 92.6% in this paired cold software-GPU run. Both trials used Linux WebKit 26.6, WebGL2 fallback, 26 scanned models, at least 30 live units for the busy segment, blocked remote traffic and no page errors.

| Frame statistic | Before | After |
| --- | ---: | ---: |
| Longest visible busy-battle frame | 7,132 ms | 530 ms |
| Visible busy-battle p95 | 805 ms | 426 ms |
| Longest entry/loading frame | 3,792 ms | 3,818 ms |
| Longest boot frame | 2,822 ms | 4,296 ms |

**Observed cause.** The first battle render call took 6,751 ms inside the 7,132 ms gap. The match began while a separate full-scene shader warm-up was still running. The menu canvas’s size could change again on entry, causing another full render of hidden batches for the resized drawing buffer. Audio decode promises completed after the gap as well; that wall time does not establish that the decoder caused it.

**Fix.** Leave the menu’s small arena slot and set battle dimensions first, show an explicit loading stage, then allow the main and shadow pipelines to warm without a competing live frame. Wait briefly for the optional spell atlas with a fallback, cache the already-primed battle buffer size, and only then expose live input and frames. This is presentation timing; card rules, tick math, wire formats, and replay verification are unchanged.

The fix moves unavoidable first-time graphics preparation out of visible play; it does not claim a quicker cold boot or hardware iPhone numbers. The after run recorded 10.54 s in battle preparation on this software host. Busy battles still are not 60 fps on this software renderer. [Playwright’s WebKit notes](https://playwright.dev/docs/browsers).

Reproduce with npm run build -w @games/chaos-clash, then CHAOS_RUNS=1 node scripts/dev/measure-webkit-battle.mjs <out.json> in a WebKit-enabled environment. Raw RAF samples and matching render/warm-up timings: [before](baseline.json) and [after](candidate.json).
