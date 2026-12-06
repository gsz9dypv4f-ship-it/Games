# Mythic signatures and UNSTOPPABLE crown aura

| Ability / state | Bright Toy Enamel treatment | Native Medium before → after |
|---|---|---|
| Octo Overlord · Ink Storm | Violet ink tentacles, mint glints and a broad existing reach ring | [Ink Storm](review/ink-medium-iphone.jpg) |
| Junk Golem · Scrap Armor | Interlocking gold and zinc plates, open centre and a following anchor | [Scrap Armor](review/armor-medium-iphone.jpg) |
| Storm Wyrm · Tempest Dive | White-cobalt bolt and wind crown on the actual storm landing | [Tempest Dive](review/tempest-medium-iphone.jpg) |
| Void Colossus · Black Hole | Purple accretion lens with a held phase and collapsing tail | [Black Hole](review/hole-medium-iphone.jpg) |
| Phoenix · Rebirth Flare | Incandescent wings and wide fire ripples from the actual nova event | [Rebirth Flare](review/rebirth-medium-iphone.jpg) |
| UNSTOPPABLE | Warm hollow gold crown with rose ticks and white bevel, outside the team ring | [Upgraded and plain Scrap Bots](review/aura-medium-iphone.jpg) |

The board uses the production Sunny Park bake, production camera, HUD, original art and 20 live troop entities at a fixed moment in a 390×845 Medium viewport. The five abilities are real simulation commands or their real effect events, not demo animation particles injected into the game. The normal opponent Scrap Bot stays plain. Its blue/red and other upgrade tiers are not overwritten.

[80-frame contact sheet](mythic-signatures-contact.jpg) · [Motion preview](mythic-signatures-motion.webp) · [Editable vector originals](mythic-signatures.svg). One lossless 8×10 sheet (1024×1280, cell 128×128, straight alpha with gutters), loaded for decks containing supported Mythics rather than for ordinary decks. The signature batch uses two triangles per effect. Existing ground cues remain depth-tested. An upper painted effect layer avoids clipping the silhouette behind tall models without covering DOM health bars, abilities or the HUD.

The aura allocates only when an eligible unit exists, stays hollow, respects concealment and team rings, and is one separate instanced draw. [Reduced motion holds a single peak](review/reduced-ink-medium.jpg); [the stock art played when the atlas was blocked](review/fallback-ink-medium.jpg). No changes to balance, simulation events, hitboxes, audio, or card/UI layout.

### Full quality-pass follow-up (same 390 × 845 Medium camera)

[Ink](review/qa/mythic-ink-before-after.jpg) · [Tempest](review/qa/mythic-tempest-before-after.jpg) · [Black Hole](review/qa/mythic-hole-before-after.jpg) · [Rebirth](review/qa/mythic-rebirth-before-after.jpg) · [UNSTOPPABLE](review/qa/mythic-aura-before-after.jpg) · [All six fixture receipts](review/qa/capture.json)

Open the caster silhouette through the effect centre without shrinking the visible outside perimeter. Scrap Armor already has a clean opening and is unchanged. Strengthen the hollow aura on small ground actors without obscuring the team ring. Same instanced draw budgets and no changes to combat rules or HUD. Native deterministic renderer fixture, not physical hardware.
