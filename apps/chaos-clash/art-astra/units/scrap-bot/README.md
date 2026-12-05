# Scrap Bot · Ember Salvage

Original Tripo scan, not a replacement. The source dome, single cyan eye, asymmetrical antenna, massive boots, and wrench arm are intact. Welded duplicate scan vertices and lightly regularized noisy normals rather than altering the character shape. Repainted the existing UV islands with orange enamel, brighter heat-worn edges, richer blue-steel shadow gaps, and large legible team-metal plates.

- **Team paint:** neutral bright chest plate, shoulder shells, small brow plates, rear housing inset and boot toe plates. Preview blue and red in the included sheet. No tint on the orange chassis, eye, claw, bolts or antenna. Supply team colours through `scrap-bot-team-mask.png` (white = full team colour, black = no change, linear data, use the main UVs).
- **Production texture:** a single 1024² high / 512² low embedded WebP (EXT_texture_webp). RGB is sRGB painted neutral albedo; alpha is baked directional and ambient shade, **not opacity**. Keep the shader opaque. `scrap-bot-shade.png` is a standalone texture reference; not a required extra runtime map.
- **Models:** 9,498 high and 3,798 low triangles; one skinned surface and 20 named bones per LOD. The same skeleton/clip set is shared across LODs; do not rerun the source-scan auto-rigger. glTF is +Y-up, +Z forward, bounding height 1 with boots on ground. The original scan was not edited.

| Clip | Keys (30 fps, start at 0) | Intent |
| --- | ---: | --- |
| `idle` | 0–48 | Slight motor bounce, one-eyed tracking, wrench ready; loop. |
| `walk` | 0–30 | Two short planted steps; head bobs against the body. |
| `attack` | 0–29 | Oversized wrench winds up; impact frame **10**, follow-through then recover. |
| `hit` | 0–14 | Chest jolts back, optic briefly wobbles, re-centers. |
| `death` | 0–44 | Lose balance, topple toward the claw side and settle. |
| `deploy` | 0–22 | Small drop, quick compression then return to idle. |

The walk targets the grounded ankle directly during each stance phase. Advance **0.14 normalized body heights per step** (0.28 per full loop) at the animation's playback tempo so the planted boot remains still in world space. The remaining clips have no locomotion except visual drop/fall. Fade with the existing gameplay animation policy and sync attack frame 10 to the event. No gameplay changes here.

**Review:** `scrap-bot-original-vs-repaint.jpg` uses matched camera, pose and lights before and after; `scrap-bot-team-and-motion.jpg` shows the team enamel and six key poses. `scrap-bot.blend` contains the packed cleaned source, high/low LODs, rig, actions, source shade, mask and neutral/blue/red preview paints. This is an art handoff, not an in-game performance certification.

[Large close-up at the battle camera](scrap-bot-battle-closeup-before-after.jpg).
