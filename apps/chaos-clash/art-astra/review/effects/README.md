# Section 05: Battle effects

![Effect family contact sheet with native before and art-only after](section-summary.jpg)

Nine original, bold effects for browser play. Bright single-peaks read at game size without relying on lots of detail. The before shots are native D6 effect fixtures on the actual Sunny Park battle camera. The after shots use the new atlas at a comparable visible moment on the same scene. They are art overlays, not an integrated or deployed build.

## Effect packs

| Effect | Intended cue | Assets and playback |
| --- | --- | --- |
| [Explosion](../../effects/explosion/) | Amber flash, large rim, then a short trail of chunky embers. | [Atlas](../../effects/explosion/explosion-atlas-high.png) · [Flipbook](../../effects/explosion/explosion-preview.png) |
| [Smoke](../../effects/smoke/) | Pearl-lavender puffs unfold and fade without hiding units. | [Atlas](../../effects/smoke/smoke-atlas-high.png) · [Flipbook](../../effects/smoke/smoke-preview.png) |
| [Fire](../../effects/fire/) | Bright golden flame shape with orange and pink edges. | [Atlas](../../effects/fire/atlas.png) · [Flipbook](../../effects/fire/preview.png) |
| [Ice](../../effects/ice/) | Cyan ring and large white facets, readable against grass. | [Atlas](../../effects/ice/atlas.png) · [Flipbook](../../effects/ice/preview.png) |
| [Electricity](../../effects/electricity/) | White-cyan lightning with a visibly thicker primary fork. | [Atlas](../../effects/electricity/electricity-atlas-128.png) · [Flipbook](../../effects/electricity/electricity-preview.png) |
| [Magic](../../effects/magic/) | Broad orchid and mint sweep with a bright star cue. | [Atlas](../../effects/magic/magic-atlas-128.png) · [Flipbook](../../effects/magic/magic-preview.png) |
| [Hit](../../effects/hit/) | Fast warm impact star, clear from an attack pose. | [Atlas](../../effects/hit/hit-atlas.png) · [Flipbook](../../effects/hit/hit-flipbook.png) |
| [Deploy dust](../../effects/deploy-dust/) | Low cream dust with a soft footprint cue; not a damage effect. | [Atlas](../../effects/deploy-dust/deploy-dust-atlas.png) · [Flipbook](../../effects/deploy-dust/deploy-dust-flipbook.png) |
| [Death poof](../../effects/death-poof/) | A short lilac pop, a bright core and two distinct stars. | [Atlas](../../effects/death-poof/death-poof-atlas.png) · [Flipbook](../../effects/death-poof/death-poof-preview.png) |

## Playback and mobile notes

Each high atlas is 512 × 384 with 12 frames in four columns, 128 px per cell. Straight RGBA and visible edge padding keep neighboring cells from bleeding. Where supplied, use the 64 px low atlas at low quality. Read each pack’s playback duration and blend guidance instead of assuming a global timing.

Preserve existing event anchors, target rings, and gameplay range indicators; the brighter bloom is not a replacement for those cues. Render short action FX only when needed; avoid excessive additive stacking or full-screen flashes. A reduced-motion presentation can use a single held keyframe with a gentle opacity fade. Fire can loop; other effects should use their own metadata.

[Review and atlas manifest](effect-assets.json). No runtime code changes, merge or deployment.

## Other completed art sections

- [Roster after the phone-scale review](https://github.com/gsz9dypv4f-ship-it/Games/pull/89)

- [Five arena tower sets and reward props](https://github.com/gsz9dypv4f-ship-it/Games/pull/90)

- [All 45 card portraits](https://github.com/gsz9dypv4f-ship-it/Games/pull/91)

- [Bright Toy Enamel interface](https://github.com/gsz9dypv4f-ship-it/Games/pull/92)
