# Chaos Clash morning handover

## Ready for review

| Work | PRs and verification |
| --- | --- |
| Original art and QA | [#101](https://github.com/gsz9dypv4f-ship-it/Games/pull/101) icon · [#102](https://github.com/gsz9dypv4f-ship-it/Games/pull/102) concept sheet · [#103](https://github.com/gsz9dypv4f-ship-it/Games/pull/103) upgrade icons · [#104](https://github.com/gsz9dypv4f-ship-it/Games/pull/104) arena life · [#106](https://github.com/gsz9dypv4f-ship-it/Games/pull/106) unlock art · [#107](https://github.com/gsz9dypv4f-ship-it/Games/pull/107) Forgeframe art · [#108](https://github.com/gsz9dypv4f-ship-it/Games/pull/108) offer readability · [#109](https://github.com/gsz9dypv4f-ship-it/Games/pull/109) launch art · [#110](https://github.com/gsz9dypv4f-ship-it/Games/pull/110) tower damage · [#111](https://github.com/gsz9dypv4f-ship-it/Games/pull/111) full art QA. |
| Eight selected cards | [#117](https://github.com/gsz9dypv4f-ship-it/Games/pull/117), 567 tests. Every card came in at 46.67–51.25% over 480+ resolved paired bot battles; highest UNSTOPPABLE holder: 54.38%. See the PR for Worldsplitter, team-paint shots and raw results. |
| Art, audio and cosmetics | [#105](https://github.com/gsz9dypv4f-ship-it/Games/pull/105) Mythic FX, [#112](https://github.com/gsz9dypv4f-ship-it/Games/pull/112) earned cosmetics, [#113](https://github.com/gsz9dypv4f-ship-it/Games/pull/113) Trophy Road, [#114](https://github.com/gsz9dypv4f-ship-it/Games/pull/114) original audio and credits, [#115](https://github.com/gsz9dypv4f-ship-it/Games/pull/115) Cosmetics tab and earned emotes, [#116](https://github.com/gsz9dypv4f-ship-it/Games/pull/116) Forgeframe runtime. |
| Queue 2 | [#118](https://github.com/gsz9dypv4f-ship-it/Games/pull/118) WebKit, [#119](https://github.com/gsz9dypv4f-ship-it/Games/pull/119) events, [#120](https://github.com/gsz9dypv4f-ship-it/Games/pull/120) profile/history, [#121](https://github.com/gsz9dypv4f-ship-it/Games/pull/121) guided practice, [#122](https://github.com/gsz9dypv4f-ship-it/Games/pull/122) quests, [#123](https://github.com/gsz9dypv4f-ship-it/Games/pull/123) battle moments and [#124](https://github.com/gsz9dypv4f-ship-it/Games/pull/124) accessibility. Standard checks: 526–542 tests per PR, typecheck and build. |
| Queue 3 | [#125](https://github.com/gsz9dypv4f-ship-it/Games/pull/125) friend-invite recovery, 531 tests; [#126](https://github.com/gsz9dypv4f-ship-it/Games/pull/126) phone/Chromebook art review and three fixes, 526 tests; [#127](https://github.com/gsz9dypv4f-ship-it/Games/pull/127) loading and cache, 530 tests; [#128](https://github.com/gsz9dypv4f-ship-it/Games/pull/128) reliable 2v2 and card-art CI, 526 tests and 11 native browser checks. |

## Preview and limitations

Handover branch checks: 526 tests, workspace typecheck, and both production builds passed locally.

- Preview branch checked at `1c666cb`. [Hosted preview](https://gsz9dypv4f-ship-it.github.io/Games/chaos-clash-preview/): Claude’s UI and earlier unit integrations, audio, Trophy Road and base cosmetics are in the branch. Open PRs are not part of that branch. Nothing here was merged or deployed by the author.
- WebKit’s longest live battle frame was **7,132 → 530 ms** in one 390×845 Medium software-browser pair. Cold-load body transfer fell **20.37 → 19.90 MB** in Chromium; warm transfer stayed at zero and load time did not improve on the warm sample. [Loading before/after](handover-media/loading-before-after.jpg). These are test-environment measurements, not physical iPhone timings.
- [Art comparison sheets](https://github.com/gsz9dypv4f-ship-it/Games/tree/aa3de2b5bb8c5d2500039dc9c95f0648fe2b0c35/docs/art-review-followup) include approved-to-preview and before/after at 390×845 and 1366×768. We corrected three gaps: a low-contrast Settings title, clipped names and an overlapping info control. The roster review includes 18 approved unit rigs and 19 retained stock models.
- In one local comparison on the same app build, all four Chromium/WebKit players verified matching checkpoints in **69 seconds**; the old test failed after **149 seconds**. The CI split keeps all 110 browser cases. Hosted CI wall-time savings are not yet verified.
- Replay history is local to this device and account. The separate new Quest Journal Playwright economy spec was not run; the standard suite, actual local Worker authority checks, and 390×845 UI proof passed.

## Review order and remaining work

1. Review [#117](https://github.com/gsz9dypv4f-ship-it/Games/pull/117) before integrating the 53-card bot changes. Preview contains 45 cards; its 400-match random-deck smoke ranged 39.3–59.1%. The new bot policy is tested in isolation, not wired or balanced against 53.
2. Resolve the pending relay/routing overlap before integrating matchmaking, battle reconnects, rematch acknowledgements, connection quality and leaving. [#125](https://github.com/gsz9dypv4f-ship-it/Games/pull/125) fixes invite recovery only. Ship the app and relay together: #117 uses protocol v4/replay v3, #119 uses v5/v4. Resolve them on one version without downgrading, then re-run the combined relay and replay suite.
3. Leave broader screen and roster lazy-loading until overlapping startup, UI and audio PRs land. The current size PR keeps the loading screen, offline cache and stock model fallbacks.

**Milo’s call:** No blocking design decision. For review, start with #117 and its Worldsplitter capture; landing the eight cards first gives the bot and relay follow-ups a stable 53-card base.
