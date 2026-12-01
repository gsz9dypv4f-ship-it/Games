# Adding a GOD card (e.g. a 3D scan)

Everything is ready: adding a GOD card is **one data entry + one model file**.

1. **Model file.** Put the model in `apps/chaos-clash/public/models/`, e.g. `brother.glb`.
   - Format: glTF (`.glb` or `.gltf`).
   - Phone-friendly size: ideally under about 50k triangles and 2048px textures.
   - If the file has animations, note their names (for example `Idle`, `Walk`, `Punch`).
   - A Gaussian-splat scan (`.ply` / `.spz`) is a different thing: it needs converting to a mesh first, or adding splat support. Ask Claude.
2. **Card data.** In `packages/chaos-core/src/godCards.ts`, copy the template into `GOD_CARDS`.
   - Set the name, the stats and `model.file: 'models/brother.glb'`.
   - Use `render: 'realistic'` for a photoreal look: the model keeps its own materials, with no cartoon outline.
   - `height` is how tall it stands in the arena (6.5 = clearly taller than the Mech Titan, which is about 4.6). It works whatever units the scan was saved in. Adjust `yOffset` (feet on the ground) and `facing` (turn to face the enemy) until it stands right.
3. **Picture (optional).** Put a card picture in `apps/chaos-clash/public/cards/` (create the folder for the first one) and set `art: 'cards/<file>.png'`. Otherwise the picture is rendered from the model.
4. **Secret code (optional).**
   - Run `node scripts/hash-code.mjs "THE CODE"`. It prints a hash.
   - In `packages/chaos-core/src/codes.ts`, add `{ hash: '<that hash>', reward: { type: 'card', card: '<card id>' } }` to `SECRET_CODES`.
   - Only the hash is stored, never the code itself.

**What you get automatically:**
- A gold animated frame and a "GOD" rarity tag.
- A deck limit of 1 GOD card.
- A tiny drop chance from Chaos Chests only.
- Uniqueness: only one of yours on the field at a time.
- The dramatic entrance: the screen dims, a golden title appears, and the unit slams down with a shockwave and screen shake.

**Trying it without the real model:** open the game with `?devgod`. That adds a stand-in "Golden Colossus" GOD card, made in code and loaded through exactly the same model-file path.
