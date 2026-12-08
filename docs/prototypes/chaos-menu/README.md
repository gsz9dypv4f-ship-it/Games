# Menu parity prototype (not shipped)
Open index.html locally. No network, profile changes, online queue or reward calls. All UI/branding here is original. This is a routing and hierarchy mock, not parity with a current Supercell client.

| Flow | Reference behavior | Existing Chaos Clash integration |
|---|---|---|
| Battle / Arena | Battle uses the selected playlist; tap Arena for progression | Owner selected original C.H.A.O.S. as default Battle playlist; preserve direct bot practice and actual online invitation/2v2 choices. Wire original mode only once it exists. Open current Trophy Road from Arena. |
| Cards | Decks and Collection, card arrangement and details | Retain eight active slots, average elixir, existing validation, card info/upgrade/equip. Multiple modes/decks are separate data work. |
| Shop | Distinguish gift, offers and payments | Use existing verified purchase and daily claim; never preview real receipts. |
| Season | Season hub is the home for Pass, current events and season news | Link current Events, Season Pass and quest journal without new reward hooks. |
| Social | Invite/select the route before launching multiplayer | Use existing friend room and public 2v2, not a fake public ranked button. |
| Rewards | Milestones and earned rewards have distinct destinations | Preserve current Chests, Road, Pass, Shop and journal protections. |

Official behavior references: [1v1](https://support.supercell.com/clash-royale/en/articles/1v1-battle-2.html), [Trophy Road](https://support.supercell.com/clash-royale/en/articles/trophy-road-5.html), [Cards and Decks](https://support.supercell.com/clash-royale/en/articles/cards-and-decks-6.html), [December Season Hub](https://support.supercell.com/clash-royale/en/articles/whats-new-december-2026.html). The linked Deck Menu image is older than December 2026; the Season Hub image is promo art. Do not infer pixel metrics from them.

First shipping slice only: revise Arena and Mode discoverability and preserve all existing callbacks. Verify at 320×568, 390×845 WebKit and 1366×768 Chromium (keyboard, visible buttons, no horizontal overflow, no unexpected navigation or payment). Standalone prototype does not authorize production changes.
