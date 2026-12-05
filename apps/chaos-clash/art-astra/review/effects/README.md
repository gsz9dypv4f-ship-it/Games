# Section 05: Battle effects

![Effect family contact sheet with native before and art-only after](section-summary.jpg)

Nine original, bold effects for browser play. Five large spells carry broad flashes, layered glow and readable shockwaves; everyday hits, dust and poofs remain compact. The before shots are native D6 effect fixtures on the actual Sunny Park battle camera. The after shots use the new atlas at a comparable visible moment on the same scene. They are art overlays, not an integrated or deployed build.

## Revision: big spells at phone scale

[Native game vs. original art vs. revised art](spell-scale-before-after.jpg) · [Motion preview](spell-motion.webp) · [Measured comparison and suggested sizing](spell-scale.json).

Explosion, fire, freeze, electricity and magic have larger flashes, soft glow and a separately readable expanding wave baked into the existing atlas frames. All five are at least as wide and tall as the measured native cue at this camera, using visible pixels instead of sprite bounds. Hit, deploy dust, death poof and smoke are unchanged.

| Revision | Reference | Native visible | Revised visible |
| --- | --- | --- | --- |
| Explosion | Plasma Bomb: Chain Reaction (impact) | 129 × 113 px | 139 × 130 px |
| Fire | Phoenix Rebirth Flare | 82 × 65 px | 96 × 90 px |
| Ice | Freeze Pulse: Absolute Zero | 152 × 115 px | 163 × 155 px |
| Electricity | Storm Wyrm: Tempest Dive | 74 × 97 px | 124 × 103 px |
| Magic | Gravity Well | 76 × 62 px | 93 × 78 px |

[Meteor Extinction Event large-impact check](meteor-large-impact.jpg): 213 × 157 px native versus 216 × 200 px revised; use the event-specific large explosion scale, not the default Plasma Bomb size. Leave persistent effects such as scorch, burn zones or the vertical Storm Wyrm arrival beam on their own existing layers.

Values are for a 390 × 845 portrait reference, **not** fixed sprite sizes across phones. Scale the overlay against the game’s projected event footprint. Keep the soft glow out of range and target calculations. Draw the reference flash/wave once on cast or impact; only the sustained core should loop where needed. If the native effect already shows a target disc, keep that cue separate instead of making the visual ring a second ground marker.

## Effect packs

| Effect | Intended cue | Assets and playback |
| --- | --- | --- |
| [Explosion](../../effects/explosion/) | White-hot flash, broad amber bloom and expanding shockwave. | [Atlas](../../effects/explosion/explosion-atlas-high.png) · [Flipbook](../../effects/explosion/explosion-preview.png) |
| [Smoke](../../effects/smoke/) | Pearl-lavender puffs unfold and fade without hiding units. | [Atlas](../../effects/smoke/smoke-atlas-high.png) · [Flipbook](../../effects/smoke/smoke-preview.png) |
| [Fire](../../effects/fire/) | Yellow-white flare, orange glow spreading from ground and a warm shockwave beneath the flames. | [Atlas](../../effects/fire/atlas.png) · [Flipbook](../../effects/fire/preview.png) |
| [Ice](../../effects/ice/) | Cold white flash, cyan glow and a frost wave. | [Atlas](../../effects/ice/atlas.png) · [Flipbook](../../effects/ice/preview.png) |
| [Electricity](../../effects/electricity/) | Wide blue-white flash, halo and bright spreading shockwave. | [Atlas](../../effects/electricity/electricity-atlas-128.png) · [Flipbook](../../effects/electricity/electricity-preview.png) |
| [Magic](../../effects/magic/) | Orchid flash, deep pink glow and expanding rune-like wave around the central star. | [Atlas](../../effects/magic/magic-atlas-128.png) · [Flipbook](../../effects/magic/magic-preview.png) |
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
