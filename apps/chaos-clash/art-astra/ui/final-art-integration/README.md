# Final art in the approved UI

These are art-only mockups, not live UI. Each uses the same 390 × 845 CSS px layout at 2× (780 × 1690). The comparison sheets pair the existing native capture with the #87 design and then with that exact layout using #91 card and #90 reward artwork. **Battle Deck and Collection are two scroll positions of one screen**, not new tabs.

| Surface | Final art | Native → design → final |
|---|---|---|
| Battle Deck, top of Cards | [Portrait](deck-final-art.png) | [Comparison](deck-native-design-final.jpg) |
| Collection, same page scrolled | [Portrait](collection-final-art.png) | [Comparison](collection-native-design-final.jpg) |
| Scrap Bot Card Info | [Portrait](card-info-final-art.png) | [Comparison](card-info-native-design-final.jpg) |
| Shop / Rewards | [Portrait](shop-final-art.png) | [Comparison](shop-native-design-final.jpg) |

## Asset placement

Paths here are relative to the game's existing **art-astra/** folder in the corresponding art handoff. They refer to the source assets; this folder does not add copies for runtime use.

| Existing area | Artwork to use |
|---|---|
| Eight Battle Deck portraits, in normal reading order | #91 `cards/hero/{scrapBot,laserDrone,streetBrawler,alienSwarm,hacker,turret,plasmaBomb,freezePulse}.png`. |
| Owned Collection portraits in the depicted scroll region | #91 `cards/hero/{raptorRider,ratPack,rocketKid,graffitiKid,skateGoblins,fireflyDrones,pogoBot,ninjaFrog,boomBox,jetpackChimp,mushroomMob,lanternGhost,tarPit}.png`. |
| Three locked Collection portraits | #91 `cards/hero/{mechTitan,gooMonster,portal}.png`. The lock presentation can locally desaturate and dim the art, but the lock icon and original status remain separate. |
| Scrap Bot Card Info stage | #91 `cards/hero/scrapBot.png` as the final-art still in the same hero stage. This mockup does not replace the live rotatable model or change the hint and controls. |
| Shop Daily Deals, Sewer Rats and Jetpack Chimp | #91 `cards/hero/ratPack.png` and `cards/hero/jetpackChimp.png`, respectively. Preserve quantity and info buttons above the art. |
| Shop, Builder Bundle, and chest shop row | #90 `props/chests/chest-gold-closed.png` for the Builder Bundle; `props/chests/chest-{silver,gold,legendary}-closed.png` in the three chest tiles. Prices and offers stay native. |
| Currency counts and prices; free gift and coin pile | #90 `props/rewards/coin/coin-icon-256.png` and `props/rewards/gem/gem-icon-256.png`. The coin pile reuses layered instances of that actual coin artwork. No extra pile sprite is needed. |

Unit portraits are alpha-trimmed and fitted, not stretched. Full-bleed spell artwork is center-cropped to the existing tile well. The mockups retain the #87 rarity frames, cost plates, reward badges and layout; the independent #91 rarity-frame set stays in its own handoff. They preserve the approved #85 casing, typography, contrast conventions and sticky controls. Dynamic amounts, timings, states, selection, scrolling, purchases and accessibility behavior still belong to the game.

The native references are existing local captures of the same example account, not new purchases or account edits. All substitutions are flattened into the review PNGs and JPEGs. There is no runtime, gameplay, economy, code, or deployment change.
