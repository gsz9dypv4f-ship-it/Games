# Sabre-tooth

Original art for the existing rare pouncing ice-age cat. Honey-cream fur, broad paws, round ears, golden eyes and large curved ice sabres make the cat readable from overhead as well as head-on. An ornate saddle blanket, shoulder guards, haunch guards, and helmet crest are the only team regions. Blade enamel, cyan sharpened edges, brass, fur, and eyes do not switch hue with the team.

**Art package.** Editable packed Blender source; high and low GLBs (9,870 / 3,885 triangles), 1024² and 512² embedded textures; neutral albedo, RGBA painted shade and binary team mask; red and blue color proofs. Three material roles in the neutral GLB: fixed, fixed glow and team tint. Use the single atlas and mask when practical; no dynamic lights or refraction needed. Team proofs are visual examples, not additional runtime textures.

**Rig and axes.** Four articulated legs (two links each), independent head/jaw, ears and tail, body and root (15 joints). Blender Z-up, −Y forward; glTF Y-up and +Z forward with normalized height, paw bottoms at zero. Both tiers share six 30 fps clips: `idle` 48f, `walk` 25f, `attack` 38f, `hit` 19f, `death` 42f, `deploy` 34f. Attack clip: crouch → reach → bite → land. See `sabre-tooth-pounce-motion.jpg` for three actual Blender poses. Do not use animation root travel to change game positions.

**Bite art only.** `sabre-tooth-pounce-stamp.svg` and its transparent 256² PNG show a compact cyan/lilac triple swipe and ground arc. The JPG checks legibility at 64 and 44 px. Use only for an existing pounce/presentation event: this does not change range, area, hit rules or when the first double-damage bite triggers.

**Review.** Studio and battle comparisons use native world mesh height 2.192112 with the same rest placement and framing. Battle is a shared optical close-up from the exact native 22° portrait projection, not a gameplay scene or new camera.
