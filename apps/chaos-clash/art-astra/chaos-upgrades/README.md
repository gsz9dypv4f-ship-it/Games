# Chaos upgrade glyphs | Bright Toy Enamel

180 original SVG glyphs, one for each of the four upgrades on each of the 45 regular cards. Every glyph has its own shape and card/ability cue. Rare is a cyan rounded shield, Epic a cut amethyst, Legendary a gold crest, and UNSTOPPABLE a hot magenta double crest with a separate slow animated sparkle. Symbols retain the existing tier label. Reduced motion leaves a full static crest and glyph.

- [Catalog: cards 1–15](review/catalog-1.jpg), [16–30](review/catalog-2.jpg), [31–45](review/catalog-3.jpg). These show the packed artwork at **36 CSS px**, the actual offer icon size.
- Compare the existing offer against the new icons: [Rare/Epic/Legendary](review/offer-all-medium-iphone.jpg) and [UNSTOPPABLE](review/offer-hot-medium-iphone.jpg). Production HUD on a fixed previously captured Sunny board, 390×845 iPhone viewport. Only the icon graphic changes.
- [Normal-motion UNSTOPPABLE](review/unstoppable-motion-enabled.jpg). The glow/sparkles are a separate thin overlay lasting 3.8 seconds per cycle; no fast strobe or whole-screen flash.

## Asset map and integration

[Manifest](manifest.json) uses the real modifier ID, `cardId.upgradeKey`, not the shared behaviour label. It links each ID to its master, grade frame, optional overlay, packed symbol and source checksum. God/developer/synthetic modifiers retain their stock glyphs.

The two runtime files contain one batched vector sprite (~28 KB gzip) and one small animation overlay. The icon-only resolver uses the existing ID and tier. It preserves the existing offer/card info layout, button callbacks, game logic and upgrade definitions. No scene geometry, textures, sounds, input, gameplay or network code changed.
