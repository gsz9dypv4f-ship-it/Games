# Chest and reward art on Medium

[Matched iPhone-size comparison](chests-and-rewards-medium-iphone.jpg): approved Blender references and the unchanged game reward screen at 390 × 845, with a local test reward. Used the existing chest screen and its real click handler for all five chests, verifying all eight authored lid frames and both coin and gem reveal icons. The native app also loaded the new pack on Medium.

The runtime loads the approved chest poses, coin, gem, trophy, and three team crown pictures as one versioned set of transparent WebP files (367 KB in one response, 269 KB gzip in the build). The default no longer loads nine 3D props or borrows the game canvas to capture icons on every fresh build. The original icon renderer remains a fallback. The existing renderer interface and build-keyed IndexedDB cache are unchanged; the hinged pose frames are independently usable images for the existing reveal sequence.

Chest pictures are 240 × 225, rewards 128 × 128; no text is baked in. The approved elixir image is available as the elixir field in the pack but the existing HUD drop is deliberately untouched. The approval-source Blender models and canonical art remain under art-astra/props/. No UI, economy, save, battle logic or online files are changed.
