# Sunny Park 3D geometry and input lab

This standalone, DEV + loopback-only Three.js diagnostic uses the actual 1v1 combat simulation and bot on 29×52 and 33×60. It is not the game's main Match, Sunny Park production scene or baked assets. Three-dimensional geometric marker models represent the six authoritative towers and troop entities. River banks and bridge colliders' visual widths/depths are drawn from the same ArenaSpec; perspective camera fit and pointer raycast share the same transforms. Selected cards queue through authoritative canPlay. Invalid clicks are rejected rather than reproducing main-game drop snapping.

Run with repo dependencies installed:

```sh
npx vite --config tools/sunny-3d-lab/vite.config.ts --port 44229 --strictPort
node --test tools/sunny-3d-lab/scene.test.mjs
```

Open `http://127.0.0.1:44229/?wide`; omit `wide` for stock. Tap/click a card and then a tile, or drag. No account, network, replay save, service worker, hosted routes, rewards or progression. The existing main app and default remain untouched.
