# Local Sunny Park geometry opt-in

The default Simulation constructor, public arena helpers, record/codec and protocol remain stock. The isolated branch adds a second explicit constructor argument, `'sunny-33x60-v1'`, for 1v1 local bot/fixture matches only. It is not a field in SimOptions and is not installed by any app, browser route, replay or relay entry point. No new replay version or protocol number is assigned, and the earlier design-only version proposal is intentionally removed.

Simulation, next-expansion effects and bots now read the same match-bound immutable geometry. Ground crossing, tower coordinates, ordinary/anywhere deploy bounds and expansion-card clipping all use the selected spec. Stock replay hashes and default bytes stay fixed. The wide hash includes its geometry ID; a wide match cannot be serialized by the existing stock-only ReplayRecorder. Movement/ranges are unchanged. No live, preview, player-state, backend or art changes.

## Verification

From repo root:

- `node --test tools/sunny-arena-spec/arenaSpec.test.mjs`
- `npx vitest run packages/chaos-core/src/arenaOptIn.test.ts packages/chaos-core/src/replay.test.ts packages/chaos-core/src/expansionNextCatalogue.test.ts`
- `npm run typecheck -w @games/chaos-core`

The deterministic interleaved stock / wide / wide fixture measures full authoritative bot matches (same deck and seeds, not a balance suite): stock 4,553 ticks, 92 commands; wide 4,074 ticks, 79 commands. At 20 Hz that's 227.65s and 203.70s. Both wide copies yield the same commands and hash (`149ee455`). The old stock replay SHA-256 fixture is byte-pinned. For broader balance data see the independent 2,880-match geometry lab; treat the single full-match fixture as a determinism check, not a pacing prediction.

## Next gates

1. Developer-only rendering/input route shares the same Simulation spec with coordinate conversion, placement and camera. Update geometry and facing art, then verify all towers, bridges, hand and deploy snapping on 390×845 WebKit and 1366×768 Chromium. No circuit through player progress or signed rewards.
2. If a temporary visual route is useful, disable replay controls for it until a geometry-aware recording envelope is separately approved. Keep v4–v7 stock without inference and preserve exact old hashes/bytes. Coordinate any future version allocation with the mode work owners.
3. Full roster, visual and device gates, verified replay/protocol and non-regression for online/2v2 are all still open. Do not enable widespec in ranked, events, online or deployed builds.
