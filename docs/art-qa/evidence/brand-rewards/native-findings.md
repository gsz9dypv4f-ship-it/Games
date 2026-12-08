# Local native reward audit | Medium 390×845
Isolated player save, current preview-branch code and game renderer, browser viewport at one CSS pixel/device emulation (Chromium SwiftShader, not physical iPhone). All 45 WebPs independently decoded, source and hosted pack byte-for-byte match. No real account, economy or project changes. [Raw receipt and per-run metrics](native/native-results.json); [approved vs actual #94 paired proof](https://github.com/gsz9dypv4f-ship-it/Games/blob/f66f200310b497403f8915be3bbe6ada0992798a/docs/art-integration/chests-and-rewards-medium-iphone.jpg).

Native fixture clicked the actual ready slot and ran existing code through full-screen closed, tap, first reveal, subsequent earned gems/cards and summary. Only the test profile setting is mocked. RNG does not guarantee gems for every variant. The asynchronous observer records DOM picture swaps (closed + eight distinct opens = nine), not physical presented frames. Long render gaps can hide some of these from the eye.

First opening probes: Wooden idle p95 ≈16.7ms, burst p95 ≈299.9ms from just four intervals, max ≈650ms; Silver idle p95 ≈16.8ms, burst ≈866.7ms. Synthetic software compositing and shared compute invalidate a physical iPhone FPS claim. The issue points to existing hot effects around tap/reveal and warrants on-device profile. Reduce-motion code presently hides sparks and freezes rays, but retains flashing, all eight swaps, pop and reveal transforms; pool or flatten decorative effects and use settled-open snapshot with no extra flash if future runtime work is authorized. Do not retime/cut art solely from software samples.

## Fresh native metrics

| Variant | Observed authored opening frames | Idle p50 / p95 | Open p50 / p95 | Open rAF intervals | Open max | Gems drawn |
|---|---:|---:|---:|---:|---:|---|
| Wooden | 8 / 8 | 16.7 / 16.7 ms | 233.4 / 299.9 ms | 4 | 649.9 ms | Not awarded |
| Silver | 8 / 8 | 16.7 / 16.8 ms | 866.7 / 866.7 ms | 1 | 866.7 ms | Yes |
| Gold | 8 / 8 | 16.7 / 33.3 ms | 283.2 / 283.2 ms | 3 | 400.0 ms | Yes |
| Legendary | 8 / 8 | 16.7 / 33.3 ms | 183.3 / 200.0 ms | 5 | 216.7 ms | Yes |
| Chaos | 8 / 8 | 16.7 / 16.8 ms | 16.7 / 266.6 ms | 6 | 266.7 ms | Yes |

Reward pack response count: 1; old 3D chest/coin/gem/trophy/crown requests: 0; page exceptions: 0.
[Native 1:1 slot sheet](native-slots-five.jpg) · [Native 1:1 opening/coin sheet](native-opening-five.jpg) · [Gold/Chaos coin, gem, card, summary](native-rewards-gold-chaos.jpg).

## Trophy Road and crowns
[Five distinct native Road profiles at 0 / 400 / 1,000 / 2,000 / 3,500](native-road-five.jpg) now use both current and best trophies, checked against the actual highest reached milestone and scroll position. This replaces the initial misleading same-position crop. The current layout's green Claim control can overlay the right edge of the wide arena card strip on 390px (easy to see on Neon/Junkyard/Alien/Lab rows; remaining information is still in the scroll region). Treat as existing Road UI readability, not an illustration defect. Reserve separate claim width or contain the horizontal card strip in the eventual integrated layout; no QA edit made.

[Native results example with packed gold/red crowns and grey unearned](native/results-packed-crowns.png). Blue and red HUD color arguments resolve to their exact packed file at runtime; earned default resolves gold and unearned uses the gold image with grey filtering. Both targeted assertions and Road probe report zero page exceptions. This result shot uses the real UI with controlled inputs, not a full simulated online match.
