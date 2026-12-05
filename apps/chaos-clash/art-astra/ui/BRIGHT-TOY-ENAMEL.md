# Bright Toy Enamel · secondary screen handoff

Continuing the approved bright home and battle HUD. All art is original to Chaos Clash, including shapes and game-asset illustrations. These are mockups and reusable art pieces, not a runtime change. The left sides of comparisons show the current game from a local synthetic profile; the right sides show the art targets.

| Flow | Look targets and reusable art |
| --- | --- |
| Deck, collection and card details | [Cards folder](deck/) |
| Shop and Trophy Road | [Progression folder](progression/) |
| Chest opening, card reveal and reward summary | [Rewards folder](rewards/) |
| Settings, emotes and save | [Settings folder](settings/) |
| Loading and end-of-battle (win / defeat / draw) | [Match states folder](match-states/) |

## Design continuity

- The approved palette pairs bright cobalt and cyan enamel with warm gold for the main action, deep navy ink and bevel outlines, pale high-contrast contents, pink-purple energy, and arena/team hues where meaningful. Preserve native rarity assignments (the frames illustrate all six) rather than treating every highlight as rarity.
- The shared free rounded [Fredoka font and SIL OFL](home/fonts/) are the same files as the approved Home art; use one bundled copy. Use varied weight, not extra effects on every label. Cream display type gets a dark outline; compact values and helpful text use simple high-contrast fill and tabular alignment.
- These are 9:19.5 iPhone portraits, not flattened screens to ship. Keep text, currency, rank, collection, progress, odds and settings live. Sample values and fixture outcomes are illustrative, never prices to hard-code.
- Large controls and quick states should still read at 390 CSS px. Respect top/bottom safe areas, scrolling, overflows, accessible state and labels, and a minimum 44 px hit region. High-quality graphics should not be required for readability.
- Motion is a short emphasis on the one thing changing (a chest ready, a card rank, a victory crown), with a static/reduced-motion equivalent. No always-on sparkle over text or battles. Maintain the current state-machine/tap/skip semantics.
