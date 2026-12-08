# Sunny Park 33×60 browser lab (local only)

This schematic top-down player-v-bot experiment uses the real per-match simulation, not a field-size illusion. It lives outside the shipped app and uses no online or progress hooks, replay saving, tickets, rewards, service worker or baked board/model overlays. Existing Chaos Clash cards are loaded read-only; field illustrations are CSS and tower/troop pieces schematic.

Run from repository root with dependencies present:

```sh
npx vite --config tools/sunny-battle-lab/vite.config.ts --port 44228 --strictPort
```

Open `http://127.0.0.1:44228/?wide` for 33×60; remove the query for the exact 29×52 simulation in the same schematic renderer. Developer mode and a loopback host are both required. Tap card then field, or drag. Desktop supports 1–4, arrows, Enter and Escape. The river, bridge footprint, tower/troop placement, hit testing and bot all take dimensions from the same authoritative match. Per the original lab, invalid selections are rejected rather than using the main app's drag snapping.

Projection and geometry tests (Node 24): `node --test tools/sunny-battle-lab/geometry.test.mjs tools/sunny-arena-spec/arenaSpec.test.mjs`.

The shipped 3D arena, release balance, replay protocol, online and actual iPhone hardware are not validated by this experiment.
