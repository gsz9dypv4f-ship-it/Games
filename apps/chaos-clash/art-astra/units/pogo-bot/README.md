# Pogo Bot — one-eyed spring rider

Original art-only target for Pogo Bot. Giant team-tinted capsule, wide bumpers and body panels, pale ceramic face, single mint-and-teal lens, tiny smiling LEDs, sunny spring, coral antenna, and black limited to a thin eye keyline. The high-angle silhouette keeps a broad colored upper half and a clearly separate bright spring. No game code, new rule, combat effect, target or ability is introduced.

The existing card hops over the first blocker and rushes buildings. Its art gestures preserve bouncy locomotion and a toy-like headbutt. The optional landing stamp visualizes this silhouette; it does not change a hit, area, or any effect radius.

| File | Purpose |
|---|---|
| `pogo-bot.blend` | Editable source with both model tiers, packed textures, 14-joint articulated spring and six editable 30 fps clips |
| `pogo-bot-high.glb` / `pogo-bot-low.glb` | 9,870 / 3,900 triangles; embedded 1024² / 512² textures |
| `pogo-bot-albedo.png` | Neutral paint atlas at 1024² |
| `pogo-bot-shade.png` / `-shade-low.png` | Matching RGB and painted shade in alpha at 1024² / 512² |
| `pogo-bot-team-mask.png` | Exact 1024² binary mask in the same UV; noncolor |
| `pogo-bot-team-blue-proof.png` / `-team-red-proof.png` | Recolor previews only; no extra required runtime textures |
| `pogo-bot-bounce-stamp.svg` / `.png` | Same 256² independent transparent landing graphic, SVG editable |

**Axes and color.** Blender Z-up, −Y forward. glTF Y-up, +Z forward. Normalized rest height and zero contact-bottom. No baked unit hover or ground marker; don't derive movement/placement from the model's pose. Neutral `team_tint` across the shell, outer bumpers, foot-plates, rear hatch, handle grips and boot shells. Keep the eye, springs, face, fixed coral antenna and pearl trim independent. Atlas-based lighting plus a modest fixed-light channel suffices; no dynamic reflection system needed.

**30 fps clips.** `idle` 42 frames, `walk` 30 (in-place pogo cycle, compressed pose around frame 6, air apex around 19), `attack` 33, `hit` 17, `death` 44, `deploy` 31. Independent carrier travel follows the elastic spring, with the eye face and antenna kept separately articulated. These are art markers, not new game timing, leap or movement rules.

**Review.** Before/after studio and 22° battle pictures use native measured 3.980196 world art height, exact normalized position and the same scene/cameras. They are look proofs, not a deploy or gameplay screenshot. Team/rear proof verifies color assignment; `pogo-bot-bounce-proof.jpg` (64/44 px) demonstrates the separate sprite. Refer to existing game VFX events rather than adding new ones.
