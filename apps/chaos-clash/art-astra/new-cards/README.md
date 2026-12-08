# Eight new cards | Bright Toy Enamel
[All eight on one sheet](eight-card-summary.jpg). This PR adds no entries to the game and changes no gameplay, UI or public assets. The card designs use the existing roster in `packages/chaos-core/src/balance.ts` as a baseline. Proposed numbers are level-one playtest inputs, not measured balance or approved changes.

| Card | Type and rarity | Elixir | Role and matchups | Review |
|---|---|---:|---|---|
| Kite Courier | Troop · Common | 2 | One quick movement delivery for an ally. Cheaper support rather than Laser Drone DPS; Sky Harpoon can shut it down. | [Design](kite-courier/) · [iPhone comparison](kite-courier/sunny-park-iphone.jpg) |
| Kitecatcher | Troop · Rare | 3 | Mobile anti-air without Sky Harpoon's reel. Good into Jetpack Chimp, inefficient into Scrap Bot and Sewer Rats. | [Design](kitecatcher/) · [iPhone comparison](kitecatcher/sunny-park-iphone.jpg) |
| Patchwright | Troop · Epic | 4 | Gives one teammate a brief protective buffer. Buys time against Rocket Kid, not sustained splash or a swarm. | [Design](patchwright/) · [iPhone comparison](patchwright/sunny-park-iphone.jpg) |
| Aurora Regent | Troop · **Mythic** | 6 | **Prism Relay:** Spend 2 elixir to trade places with an eligible ally after a visible warning. An alternative to Portal's forward jump, with no healing or immunity. | [Design](aurora-regent/) · [iPhone comparison](aurora-regent/sunny-park-iphone.jpg) |
| Taffy Anchor | Building · Rare | 3 | Low-damage charge interception. Designed to check a Raptor Rider or Thunder Rhino, not flying pushes. | [Design](taffy-anchor/) · [iPhone comparison](taffy-anchor/sunny-park-iphone.jpg) |
| Bellroot Lookout | Building · Epic | 3 | Reveals nearby cloaked units in pulses and can target air. A utility alternative to Sky Harpoon with weaker stopping power. | [Design](bellroot-lookout/) · [iPhone comparison](bellroot-lookout/sunny-park-iphone.jpg) |
| Glitter Gust | Spell · Common | 2 | Short directional ground shove and troop chip, never tower damage. Disrupts swarms but leaves Sewer Rats alive at base HP. | [Design](glitter-gust/) · [iPhone comparison](glitter-gust/sunny-park-iphone.jpg) |
| Reset Ribbon | Spell · Rare | 2 | Clears one short control status from up to three allied troops, without healing or granting immunity. Direct damage is unaffected. | [Design](reset-ribbon/) · [iPhone comparison](reset-ribbon/sunny-park-iphone.jpg) |

## Read the comparisons correctly

The screenshots use the real baked Sunny Park, production battle camera, existing background actors and existing HUD at 390 × 845 on Medium. The six model comparisons show current roster analogs at left and the new blue/red assets under the same camera at right. Spells compare the same board before and at the impact frame. The photos are renderer fixtures, not a new deck, match replay, integration of these card IDs, or a playtest result.

Each troop/building folder has an editable Blender file, two skinned GLBs with named clips, an unframed portrait plus rarity proof, and an individual design/handoff. Each spell folder has a painted portrait and editable layered flipbooks in place of model files. See the [export and fixture validation](asset-validation.json) for measured geometry and clip names.
