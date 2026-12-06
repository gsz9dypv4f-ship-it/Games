# Major battle effects, integrated

[Approved artwork, existing game, and updated in-game Medium](approved-vs-in-game.jpg) · [Full 390 × 845 Medium impact frame](explosion-medium-390x845.png)

The updated column is direct output from the battle renderer, not an image composite. The local fixture uses the shipped Sunny bake, the phone camera (22° vertical), and fixed simulation events with camera shake disabled for comparison. The existing capture uses the original procedural effects and the same event positions. The first column shows the corresponding untouched approved source frame, including its atlas padding.

## What changes in battle

| Major visual | Existing cue preserved |
|---|---|
| Plasma Bomb, Meteor Strike and other major explosions | Timing, colored ground rings, crater, debris and separate smaller smoke/embers. The broad authored flash replaces duplicate procedural flash/fire layers when its atlas is ready. |
| Freeze and fire nova | Existing freeze radius rings and ice spikes, and the fire nova ground ring. The atlas is a short cosmetic overlay. |
| Wyrm strike, Portal and reveal smoke | The Wyrm's directional beam is unchanged; the atlas gives it a short localized target impact. The Portal swirl still marks its cast, and reveal smoke remains anchored to the unit. |

The hit, deployment and death effects still use their existing smaller procedural cues. No damage, freeze duration, combat timing, ranges, aim markers, event dispatch, or multiplayer behavior changed.

## Mobile and fallback

Six approved #93 flipbooks are packed into one straight-alpha WebP per quality tier. Medium and Low load the 768 × 384 atlas (179 KB); High loads 1536 × 768 (507 KB). The renderer uses one pooled draw with a 32-sprite cap on High or 16 on Medium and Low, and does not sample across atlas cells with mipmaps. Both assets use the existing content-hashed service-worker cache. The source art and frame timings remain in the six approved effect folders.

Each major sprite uses the event's existing position and an explicitly bounded projected size in CSS pixels. The Plasma Bomb target draws a 144 CSS px sprite at the approved scale; that is visual only. The shader is warmed offscreen. Loading failures, prewarm and a saturated sprite pool fall back to the existing procedural cue. Reduced motion uses a smaller, lower-opacity held frame with a fade rather than animated peak flash frames.

No merge or deployment.
