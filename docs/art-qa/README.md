# Chaos Clash · full art quality pass

**Verdict: the strongest art holds up. The live UI still has the biggest gap to the approved work.** Preserve Cyber Yeti, Woolly Mammoth, the bright arena identities and the 45 portrait illustrations. Fix the things that change play or recognition first: a caster lost behind its own effect, offer glyphs that look alike, and controls or labels that clip at phone width.

**Review standard.** Each row separates what is present in the public preview, what was inspected in a matched native fixture, and what is candidate art only. Targets were our approved Bright Toy Enamel sheets, matching earlier/stock versions as available, and the silhouette/value hierarchy of [Supercell’s Clash Royale](https://supercell.com/en/games/clashroyale/), not its art or design. Checked at **390 × 845 CSS px, Medium**; native battle comparisons used the 22° player lens, crowded boards, real HUD and both teams. Software Chromium is not physical iPhone Safari. No merge or deployment was performed.

| Rating | Meaning |
|---|---|
| Great | Keep. The asset does its job at the sampled size and in the sampled context. |
| OK | Works with the listed compromise, is not integrated, or is missing a required runtime verification. Check the scope beside the rating. |
| Fixed | A scoped change with before/after proof. PR-only until someone else integrates or deploys it. |
| Reverted | A previously active replacement reverted to stock by this pass. A rejected, never-active replacement does not count. |

## What still isn't good enough

1. **2v2, Trophy Road, Shop and card details (Claude Code).** At 390 px two 2v2 actions clip by 13.38 and 7.55 px and are 34 px tall. Road art runs to x=528 beneath actions. Shop info overlays a label. Card footer hides tier identifiers; the old palette and page hierarchy still lag the approved UI. Work from the [screen comparisons](evidence/ui/README.md), not a global palette change.
2. **In-browser brand integration (Claude Code).** #109 corrects the image files in a PR, but the website loading screen still uses the older typeset logo. Wire the approved boot wordmark and illustration without changing accessibility or fallback behavior. Verify install, home-screen and first launch on a physical iPhone once an authorized release includes the images.
3. **Readability at the fight camera.** Neon floor texture, Alien acid highlights and Lab teal-on-teal reduce separation on smaller shapes. Neon and Alien Princess major have stronger art candidates in #110; minor chips and several other tower states still read too similarly. Don't brighten or desaturate whole arenas; use local value separation and conspicuously different damage silhouettes. See [arena/tower evidence](evidence/arenas-towers/README.md). The marginal unit replacements identified below need exact High-stock comparisons before changing the live selections.
4. **Road and rewards need native acceptance.** New illustrations and tiles are art only. Keep currency amounts, arena names, lock/claim states and reward copy as independent live text. No new card goes beyond concept selection: #100's rejected prototypes are not live; [#102](https://github.com/gsz9dypv4f-ship-it/Games/pull/102) stays selection-only.
5. **Close out on iPhone hardware.** No physical-iPhone frame-time, thermal or Safari install test was possible. Check a busy Medium match across all five arenas, including Lab and overlapping Mythics; check animated and reduced-motion upgrade offers as well. Do not use desktop FPS to clear this gate.

6. **Cold arena fallback and opening motion.** The themed bake can miss a quick first battle just after an arena change. Prefetch on selection and retain a bounded fallback; don't swap a board during play. First-tap chest animation gaps in software and the reduced-motion flash/swaps are a separate accessibility and device-profiling handoff, not proof of a bad bitmap.

## Changes and before/after

| Change | Preview PR | Evidence |
| --- | --- | --- |
| Mythic caster visibility + brighter hollow UNSTOPPABLE cue | [#105](https://github.com/gsz9dypv4f-ship-it/Games/pull/105) | [Ink](evidence/fixes/mythic-ink-before-after.jpg), [Tempest](evidence/fixes/mythic-tempest-before-after.jpg), [Black Hole](evidence/fixes/mythic-hole-before-after.jpg), [Rebirth](evidence/fixes/mythic-rebirth-before-after.jpg), [aura](evidence/fixes/mythic-aura-before-after.jpg). All five real casts + aura rerun; Scrap Armor unchanged. |
| Five confusing upgrade glyphs separated | [#108](https://github.com/gsz9dypv4f-ship-it/Games/pull/108), art only | [All five at 36/24 px](evidence/fixes/before-after-36-24.png); [normal/reduced-motion sparkle](evidence/effects-icons/sparkle-post-reveal.jpg). IDs, counterpart art, frames and rules unchanged. |
| Approved home icon and all iOS launch sizes now in existing public image paths | [#109](https://github.com/gsz9dypv4f-ship-it/Games/pull/109), art only | [Installed images before/after](evidence/brand-rewards/installed-assets-before-after.jpg); [All launcher sizes, set 1](evidence/brand-rewards/launch-all-before-after-1.jpg) / [set 2](evidence/brand-rewards/launch-all-before-after-2.jpg); exact approved-image files at existing URLs. No change to HTML boot. |
| Neon and Alien Princess major damage now lose distinct crown sections and their bright optics | [#110](https://github.com/gsz9dypv4f-ship-it/Games/pull/110), art only | [Neon Medium](evidence/fixes/neon-princess-major-medium-native.jpg), [Neon Low](evidence/fixes/neon-princess-major-low-native.jpg), [Alien Medium](evidence/fixes/alien-princess-major-medium-native.jpg). Low/High sources only; pack/runtime still awaiting integration. |
| Road coin, Legendary and Chaos reward glyphs match the reward art | [#106](https://github.com/gsz9dypv4f-ship-it/Games/pull/106), art only | [All three at 36/48 px](evidence/brand-rewards/road-glyph-fix/road-glyph-36-48-before-after.jpg). No change to layout or claims. |

No active model was reverted without evidence. Mech Titan's candidate remains art only [#107](https://github.com/gsz9dypv4f-ship-it/Games/pull/107); both proposed Octo replacements failed the comparison and stock stays.

## Hosted Medium battle and frame pacing

Public preview: [Chaos Clash](https://gsz9dypv4f-ship-it.github.io/Games/chaos-clash-preview/). Hosted assets were loaded with GET only in a disposable browser, with offline bots and synthetic QA troops; no signed-in or external player state was touched. The software WebGL backend was pinned for a reproducible desktop run, not as an iPhone performance proxy.

| Arena | Hosted check | Live troop entities | Rigged scans ready | Proof |
| --- | --- | --- | --- | --- |
| Sunny | Baked scene | 19 | 18 | [Native screenshot](evidence/live/hosted-sunny-busy-medium.jpg) |
| Neon | Baked scene | 19 | 18 | [Native screenshot](evidence/live/hosted-neon-busy-medium.jpg) |
| Junkyard | Baked scene | 20 | 18 | [Native screenshot](evidence/live/hosted-junkyard-busy-medium.jpg) |
| Alien | Baked scene | 19 | 18 | [Native screenshot](evidence/live/hosted-alien-busy-medium.jpg) |
| Lab | Baked scene | 19 | 18 | [Native screenshot](evidence/live/hosted-lab-busy-medium.jpg) |

Cold debug spot check: Playwright skips the normal first-launch preload without an explicit flag. Changing a trophy band after boot and immediately pressing Battle took the procedural fallback; waiting in the menu for the asynchronous bake mounted the shipped art. Asset requests returned successfully, pointing to readiness timing, not lost files. This does not establish a defect for typical stored profiles. No software startup sample here is an iPhone measurement.

Alien also missed the first mount in one isolated preload-enabled run. In that run the browser reported the baked asset timeout over the GET bridge, then the fallback rendered; the settled app mounted the art. Treat this as an asset-readiness retest for real iPhone/Wi‑Fi, not a known production failure rate.

The hosted table confirms the baked terrain identities. Correct stage selection for each themed tower is verified below in the matched local renderer, not inferred from the hosted tower URLs or early-match frames.

PR #104’s paired Medium test used 20 fixed troops with Low-quality troop meshes to isolate scenery costs. Busy render submission adds two draws for Sunny and one for each other arena, with no new heavy meshes. JS medians changed by 0.0–0.1 ms; Lab p95 changed from 3.50 to 4.50 ms. These measure calculation plus submission, not finished device GPU frames. [Per-arena numbers and exact build details](evidence/arenas-towers/README.md).

## Arenas and towers

[Method and complete evidence](evidence/arenas-towers/README.md).

| Arena | Grade | Review at play scale | Targeted improvement |
|---|---|---|---|
| Sunny Park | Great | Closest to approval. Rounded foliage, earthy paths and blue crossing separate the grass, map boundaries and figures. Fountains stay ornament rather than a combat flare. The cool blue foreground figures still separate without a backdrop colour change. | Keep the current balance; avoid stronger vegetation motion or a louder foreground. |
| Neon Rooftop | OK | Night Circuit, staircase and magenta cross-lane still match the approved palette. Added actor fill helps upper shapes, but the tiled central floor and brighter purple lane are close to small violet/red/blue troop midtones; outlines rescue them only at fairly short reading distance. No request to make a night arena literally daylight. | P1: flatten only the purple playfield micro-pattern and ease side-lane magenta intensity, or isolate a modest daylight-like fill on small actors. Keep perimeter sign and stairs unchanged; retest cross-lane fighter clarity. |
| Junkyard | Great | Warm yard floor versus neutral lane and teal river matches the major silhouette and hue hierarchy. Crane and teal salvage shape stay in the background; the shipped card tray naturally hides part of the foreground loader. Most troops read immediately on the quieter dirt. | Keep terrain. Address the blue Princess's grey-lane overlap at the tower's outline or paint rather than brighten the whole scene. |
| Alien World | OK | Approved purple basalt, chartreuse river and mineral pools are all recognisable. Front lagoon detail is naturally cropped by the HUD. Cooler Princess feet and darker small units can merge with dark field and lilac lanes; the bright river draws the eye away from the smallest actors. | P1: preserve acid river hue, slightly reduce its strongest centre/foam highlight; use a brighter clean blue/ivory edge on the small low-LOD towers. Check both teams against the central dark ground. |
| Lab | OK | Cream lanes, teal coolant and yellow hazard tape are faithfully distinct as map boundaries. Blue units and blue machinery live in the same teal value family, while worn tiles add busy noise around the river fight. Foreground hologram is correctly down-weighted by the HUD. | P1: lower the central teal plate texture contrast locally; restore clean light enamel edges on small blue pieces rather than lifting all in-world cyan lighting. |

<details>
<summary>All 40 themed tower roles and damage states</summary>

| Arena | Role | Damage state | Rating | Observation |
| --- | --- | --- | --- | --- |
| sunny | king | intact | Great | Broad octagonal base, readable ochre crown and strong warm/cool band. Identifies King before any text. |
| sunny | king | chipped | OK | Actual notched shell mounts, but camera mostly sees the roof and team ring. The new marks are easy to miss without HP. |
| sunny | king | major | Great | Removal of the ochre cap and visible dark open crown reduce height/structure clearly on both colours. |
| sunny | king | rubble | Great | Flat terracotta footprint with two obvious dark chunks reads destroyed and no longer looks like a functional turret. |
| sunny | princess | intact | Great | Slim cylinder and saturated top/rim distinguish this role from the wide King beside it. |
| sunny | princess | chipped | OK | Only small own-side face marks; an otherwise identical silhouette has essentially no change at first glance. |
| sunny | princess | major | Great | Head has been visibly removed and inside exposed; short remaining cup is distinguishable from both intact and rubble. |
| sunny | princess | rubble | Great | Floor-level broken terracotta ring is easy to distinguish from the nearby active tower and matches the theme. |
| neon | king | intact | Great | Stacked stepped arcade housing and crown ring look deliberate; clean blue/red above the violet base. |
| neon | king | chipped | OK | Fine dents are physically there, but viewed down the same bright rings the shape still reads intact. |
| neon | king | major | OK | The top lens changes and loses height, but cobalt tiers and lit frame remain almost as prominent. Stage three needs a missing rim section. |
| neon | king | rubble | Great | Flat scattered machinery and open deck read unambiguously dead. Bright colour is theatrical and contained in the tower pad. |
| neon | princess | intact | OK | Correct slim role, readable red. Cobalt silhouette and saturated violet lane have little value separation for the smaller blue one. |
| neon | princess | chipped | OK | No robust visible break at phone distance. Lower priority than the weak major break, but shared decal can make both legible. |
| neon | princess | major | Fixed | Revised fracture/dead optic, art-only #110; pack not replaced. |
| neon | princess | rubble | Great | Tall coil goes away and a flat segmented debris circle reads clearly as the end state. |
| junkyard | king | intact | Great | Gold cage and blue/orange support legs stand out on the matte dirt and use a larger, distinct industrial silhouette. |
| junkyard | king | chipped | OK | Minor side rust/dent remains dependent on tilt and does not register without the health bar. |
| junkyard | king | major | Great | The rack breaks and the central top collapses to an off-centre machine stub, with the wide skirt still readable. |
| junkyard | king | rubble | Great | Low cluster of scrap is clearly separate from both lane and live turret silhouette. |
| junkyard | princess | intact | OK | Grey girders and pale foot have near-lane values, especially on the blue side. Read is mostly the gold post and HUD. |
| junkyard | princess | chipped | OK | Fine flaking on grey package does not survive the matching colour and pattern underfoot. |
| junkyard | princess | major | OK | Missing post changes the read but cold grey silhouette loses the path edge; add broad enamel damage facing camera. |
| junkyard | princess | rubble | OK | Stage is unmistakably shorter, but isolated pebbles merge into the grey tile pattern. A pale scrap edge would separate it. |
| alien | king | intact | Great | Wide squared stone support, distinct turret and light tips read as a building, not the old mushroom silhouette. |
| alien | king | chipped | OK | Small notches on the palace base barely move colour or outline in normal use. |
| alien | king | major | OK | The larger build still reads very nearly intact at 24% health. Drop one of the upper horns and expose a pale fractured crown. |
| alien | king | rubble | Great | Splayed stone and form depth sell the collapse. Footprint remains visible away from the lane without looking functional. |
| alien | princess | intact | OK | Functional glow-tipped compact tower, but the cool feet and dark top can merge into lilac paving near the camera. |
| alien | princess | chipped | OK | Barely distinguishable from intact without the exposed HP tag. Add a single bright split visible from above. |
| alien | princess | major | Fixed | Revised fracture/dead optic, art-only #110; pack not replaced. |
| alien | princess | rubble | OK | Actual flattened mesh replaces whole ring, but dull violet chunks nearly disappear into the dark side of the lane. |
| lab | king | intact | Great | Cyan reactor crown above broad porcelain enclosure reads first; cap and side livery make a clear King. |
| lab | king | chipped | OK | Small scratches/lost lip are visible in crops, not a confident normal-phone cue. |
| lab | king | major | Great | Bright reactor tip becomes a subdued recessed centre, with a real negative hole and surviving outer shell. |
| lab | king | rubble | Great | Pale flattening and distinct dark inset on teal floor communicate fully destroyed without glowing like a live reactor. |
| lab | princess | intact | OK | White/blue guards use the same cyan value family as the pale lane; red version contrasts more naturally. |
| lab | princess | chipped | OK | Minor light/casing details just soften into the lane. Needs an obvious interrupt in the front porcelain edge. |
| lab | princess | major | OK | Head becomes flatter but cobalt on cyan remains understated; open one large section of the top enamel. |
| lab | princess | rubble | OK | Square pad is shorter but nearly blends into its square pale tile lane. Keep shape, give a cool ink inset or clean warm fragment. |

</details>

## Battle models

[Approved/current stock comparisons and model decisions](https://github.com/gsz9dypv4f-ship-it/Games/blob/041d0192957c1066a0762ab99eb3ae46e79c2d38/apps/chaos-clash/art-astra/review/roster/README.md). The deployed medium build loads High troop meshes. The matched archived comparison instead uses Low troop LOD with the real lens/HUD, so these ratings do not claim a paired High asset sign-off. All 36 packed files for the 18 replacements include separate team masks and six named clips. The 19 retained stock decisions are listed, not falsely counted as reverts.

All 37 models were inspected in spaced hosted Medium lineups with both team colours. High troop rigs were ready; these are fixture placements, not matchmaking recordings.

<details>
<summary>Hosted native battle-camera troop lineups</summary>

| Board | Models |
| --- | --- |
| [1](evidence/live/roster-spaced/lineup-01.jpg) | scrapBot, laserDrone, streetBrawler |
| [2](evidence/live/roster-spaced/lineup-02.jpg) | turret, teslaCoil, cyberYeti |
| [3](evidence/live/roster-spaced/lineup-03.jpg) | junkGolem, voidColossus, ravenQueen |
| [4](evidence/live/roster-spaced/lineup-04.jpg) | woollyMammoth, thunderRhino, mushroomMob |
| [5](evidence/live/roster-spaced/lineup-05.jpg) | snowballRoller, mechaShark, ninjaFrog |
| [6](evidence/live/roster-spaced/lineup-06.jpg) | boomBox, mirrorKnight, lanternGhost |
| [7](evidence/live/roster-spaced/lineup-07.jpg) | alienSwarm, hacker, mechTitan |
| [8](evidence/live/roster-spaced/lineup-08.jpg) | raptorRider, gooMonster, stormWyrm |
| [9](evidence/live/roster-spaced/lineup-09.jpg) | ratPack, rocketKid, octoOverlord |
| [10](evidence/live/roster-spaced/lineup-10.jpg) | graffitiKid, skateGoblins, bubbleCannon |
| [11](evidence/live/roster-spaced/lineup-11.jpg) | fireflyDrones, pogoBot, sabreTooth |
| [12](evidence/live/roster-spaced/lineup-12.jpg) | jetpackChimp, phoenix, skyHarpoon |
| [13](evidence/live/roster-spaced/lineup-13.jpg) | beehive |

</details>
<details>
<summary>All 37 troop and deployable model decisions</summary>

| Unit / building | Rating | Keep / follow-up |
| --- | --- | --- |
| Scrap Bot | Great | Orange body and cyan eye split; broad shoulders, feet and claw show team immediately. |
| Laser Drone | Great | Broad team shell and distinct cyan lens; stock grey rotors were harder to separate. |
| Street Brawler | Great | Wide painted hoodie panels, warm face and punching-hand gap preserve character. |
| Turret | Great | Cobalt/coral chassis and visible barrels read better than stock's muted mass. |
| Tesla Coil | Great | Broad base panels distinguish teams; bright cyan coil gives an obvious role cue. |
| Cyber Yeti | Great | Bright ivory-ice fringe against bold pads; eyes and oversized fists are visible without dimming the body. |
| Junk Golem | Great | Warm scrap core remains visible between broad armour panels. Preserve separation when armour FX plays. |
| Void Colossus | OK | Broad cobalt/red shoulders remain a real improvement, but isolated hosted High shows a near-black center between glossy violet ridges. Open the inner values only; check on Alien and Lab before replacing. |
| Raven Queen | Great | Lavender face, wings and shoulder paint remain distinct from staff. Violet hem is closest to Neon backdrop values. |
| Woolly Mammoth | Great | Warm ivory fur, light tusks and broad saddle paint retain creature and team immediately. |
| Thunder Rhino | Great | Cyan coil separates from the stout horned body; broader frame clarifies team. |
| Mushroom Mob | Great | Cream spots and visible gills differentiate the chunky red/blue caps; not plain rounded lumps. |
| Snowball Roller | Great | White rolling mass is the key neutral silhouette; coherent team hat and scarf preserve it. |
| Mecha Shark | OK | Broad hull reads team; mouth and tooth split need stronger contrast from rear quarters. |
| Ninja Frog | OK | The lone hosted High stance is very small and both face and limbs compress, especially blue. A coherent paint patch and light eye strip may help without changing size or shape. |
| Boom Box | OK | Broad cabinet separates teams; stock speaker face had a stronger immediate cue from rear quarters. |
| Mirror Knight | OK | Shield and mohawk work; fine spikes and silver face soften at native scale. |
| Lantern Ghost | OK | Large hat is clear; pale body edges and lantern need slightly more separation on bright paths. |
| Alien Swarm | Great | Retain stock scan: distinct eyes and legs in the small clump. |
| Hacker | Great | Retain stock scan: the broad keyboard gives an immediate role cue. |
| Mech Titan | OK | Retain active stock scan pending a runtime swap decision; #107 Forgeframe is brighter and high contrast but art-only. |
| Raptor Rider | Great | Retain stock scan: rider and mount silhouettes read as separate shapes. |
| Goo Monster | Great | Retain stock scan: bold face and open arm gaps stop a single blob read. |
| Storm Wyrm | Great | Retain stock scan: body and wing gap remain readable through cast FX. |
| Sewer Rats | OK | Retain built-in stock: individual tail and back gaps read better than a merged group treatment. |
| Rocket Kid | Great | Retain built-in stock: bright broad board and head differentiate the rider. |
| Octo Overlord | OK | Retain built-in stock: thicker, clearly spaced tentacles. Two rematches did not earn a swap. |
| Graffiti Kid | Great | Retain built-in stock: broad helmet and outfit separate quickly. |
| Skate Goblins | OK | Retain built-in stock: two boards and heads carry the cue; paired figures are still tiny. |
| Bubble Cannon | Great | Retain built-in stock: oversized aqua nozzle reads on the lane. |
| Firefly Drones | OK | Retain built-in stock: wing and lamp gaps prevent the flock merging; exact identity at distance can soften. |
| Pogo Bot | Great | Retain built-in stock: gold spring and eye mark it immediately. |
| Sabre-tooth | Great | Retain built-in stock: head and foot shapes have decisive outline separation. |
| Jetpack Chimp | Great | Retain built-in stock: limbs and flare remain separate. |
| Phoenix | Great | Retain built-in stock: warm wing silhouette remains legible against the flare. |
| Sky Harpoon | Great | Retain built-in stock: tall distinct stake is instantly different from low towers. |
| Beehive | Great | Retain built-in stock: visible gold layers and entrance, not a featureless barrel. |

</details>

## Card portraits and rarity frames

[Method and complete evidence](evidence/cards/README.md).

All 45 portraits and all 45 hero images matched the public bytes. The native collection loaded all 45 portraits at roughly 68–72 px containers. The old Level footer is a wrapper issue, not damaged artwork. [58 px contact sheet](evidence/cards/card-readability-58px.png) · [Rarity frame comparison](evidence/cards/rarity-frame-comparison.jpg). The rejected concepts are not part of the live card count.

<details>
<summary>All 45 card portraits</summary>

| Card ID | Rating | Observation |
| --- | --- | --- |
| scrapBot | Great | Rust-orange/white full body and wrench replace the tightly cropped native junkbot. Face and hand separate at 58 px; clear increase in recognition. |
| laserDrone | Great | Four rotor lobes and lens read as one unmistakable silhouette instead of the old partly cropped body; lined factory backdrop stays quiet. |
| streetBrawler | Great | White hood, dark pants and raised cyber glove remain distinct in the full-body pose; the collection footer hides shoes rather than the face or glove. |
| alienSwarm | OK | Two lavender stock critters establish a group rather than the old single close-up. Thin legs below both bodies merge at 58 px, but paired heads still distinguish this from Firefly Drones. |
| hacker | Great | Stock hood and wide cyan keyboard are readable together; white edging separates the faceless visor from the cool backdrop. The keyboard stays clear of the footer. |
| mechTitan | Great | Bulky orange-white shoulders, paired fists and cockpit read better as a unit than the old chopped stock close-up. The shipped stock mesh remains correct; Forgeframe is not the active preview selection. |
| raptorRider | Great | Vertical stock profile retains both the rider head and raptor snout without the old crop swallowing the lower mount. Safe face clearance from the top-left cost chip. |
| gooMonster | Great | Bright lime shoulders and one glob silhouette pop against violet. Solving the old excessive crop keeps the face and body readable, even though the feet no longer matter. |
| turret | Great | Pale round turret with two warm lenses is easy to distinguish from the taller Tesla Coil and the barrel-shaped Sky Harpoon despite shared cool metal. |
| plasmaBomb | Great | Purple orb, bright gold ring and center crystal communicate projectile and danger with stronger contrast than the old striped sphere. Frame is correctly Rare, not Epic. |
| freezePulse | Great | Hard cyan ice facets retain a crisp pointed shape and pale highlight; snow-colored edge does not clip the model or become a white blur. |
| portal | Great | Mint void inside the upright gold arch survives reduction much better than the old neighboring circular spell glyphs; the face of the portal stays clear of the Level band. |
| ratPack | Great | Three staggered close stock rats signal pack behavior at native width. Orange background and cool bodies separate the repeated silhouettes; only snouts close to the level overlay. |
| rocketKid | OK | Stock goggled subject now fits fully instead of the overlarge weapon-side close-up. Boots/hoverboard are mostly behind the collection band, making class read rely on goggles and the small side nozzle. |
| teslaCoil | OK | Correct pale tower and branching hot top replace the bolder native glow. Pale-blue shapes on cool Lab art flatten slightly and can initially resemble Boom Box, but yellow ribbing and vertical coil still read. |
| meteorStrike | Great | Hot diagonal trail and warm diagonal motion read immediately; low value around the face of the rock is intentional and does not look like a compressed asset. |
| gravityWell | Great | Dark vortex center and bright spiral are a strong tiny-icon read; no similarity to the new upright Portal and easy distinction from Time Warp's clock. |
| cyberYeti | Great | White fur, brow and cyber glove are visible together; warm eyes and ice-blue shadow keep this readable as the approved Yeti despite its luminance. |
| octoOverlord | OK | Correct stock bulb head, crown silhouette and visible tentacle arc. Pale cyan-violet form on purple is softer at 58 px than the old loud purple character close-up, but facial landmarks remain. |
| junkGolem | Great | Salvage orange background, block crown and broad round chest/arms are coherent and read differentiated from Mech Titan's stock shoulder domes. |
| stormWyrm | Great | Cool wings, frill and bent tail separate cleanly on orange; the body fits inside the frame compared with the oversized old dragon close-up. Both wings remain distinguishable. |
| voidColossus | Great | Magenta plate, thick gauntlets and broad low silhouette anchor the Mythic without the old near-black mass; the pale violet surface still retains helmet/visor separation. |
| ravenQueen | OK | The narrower pale body and mid-frame wings leave more negative space than other Legendary cards. At 58 px the crown and torso recede into the violet backdrop. Keep costume and wings; consider a modest tighter crop/edge contrast if revisiting. |
| mechaShark | Great | Long unmistakable snout, teeth and tread read under blue lighting; sharper jaw separation against Lab blue than the close-up stock face on purple. |
| graffitiKid | OK | Portrait faithfully shows hood, face, shoes and spray tab, but straight-on neutral pose makes the tiny tool secondary. Retain actual character; this is pose/readability, not a wrong asset. |
| skateGoblins | OK | Two correct green stock riders and orange boards can be picked out, but teal-green heads against Park green lose separation at 58 px and in the HUD filter. Highest-value small backdrop adjustment with Firefly Drones. |
| bubbleCannon | Great | The tilted round barrel and bright bubble eye form one large silhouette; no missing lens, and the nearby turret and tall coil remain distinct despite a cool background. |
| fireflyDrones | OK | Two half-blue bodies communicate a different swarm, but the thin wings lose edges against similar-value Park green at 58 px. Darker/desaturated ground around the wing tips would make the biggest small improvement. |
| pogoBot | Great | Eye, round body and the visible yellow spring distinguish the small stock bot even after the collection band; the blue body is an intentional match to the stock stance. |
| sabreTooth | Great | Warm face, separated ivory fangs and cool harness stay clear at reduced size. Slight softer finish than the original yellow tank-cat, but no blur or strong misread. |
| ninjaFrog | Great | Saturated lime face, big dark eyes and squat body stand out in spite of green backdrop; not confused with slim paired Skate Goblins. |
| boomBox | Great | Front woofer and handle silhouette are unmistakable even in muted pale-blue paint; gives a very different vertical read from Tesla Coil's ribbed tower head. |
| jetpackChimp | Great | Big stock expressive face, goggles, side tanks and mitts stay legible. The compressed lower feet are hidden by the collection badge but no useful facial detail is lost. |
| woollyMammoth | Great | Low-profile trunk, curved tusks and broad blue armored back clearly show the mammoth instead of the old front-heavy crop. Warm head contrast holds at 58 px. |
| timeWarp | Great | The large yellow clock and clean orbit keep their face clear at 58 px. Distinguishable from the circular Gravity Well immediately. |
| thunderRhino | OK | Rhino profile, double horns and cyan leading edge remain right; pale body over bright orange lighting looks washed beside most Legendary cards. Worth preserving unless a palette pass is already planned. |
| phoenix | Great | Warm bird mass and one strong angular wing read better than the old sharp crop; no identity or hue confusion with the cooler Storm Wyrm. |
| mushroomMob | Great | Very clear cap, white polka-dot pattern and little face give one unmistakable size-readable silhouette; the larger stock cap-only crop no longer obscures the face. |
| skyHarpoon | Great | Thin angled weapon has a strong diagonal over a wide stable platform; blue flag and metallic tube are identifiable in actual stock stance. |
| mirrorKnight | Great | Tall blue crest, shield and bright face form a unique staged silhouette; no important crest is cropped inside the Legendary frame at 72 px. |
| snowballRoller | OK | Cool goggles and arms stay visible over the dominant white snowball. Level band's top edge hides the ball's lower curve in collection and the large white shape is the brightest character element; role still reads. |
| lanternGhost | Great | Off-white ghost trail, blue cap and warm lamp form three different value shapes. Clearly differentiated from the pale Snowball Roller. |
| beehive | Great | Orange hive tiers have clear, regular contour on green, and bee/tool dots are secondary rather than required for identification. Correct Epic version. |
| tarPit | OK | Dark bowl is clearly different from the old tilted icon but lower tar interior flattens in collection as the orange cone is the brightest isolated cue. Keep the puddle but any later touch-up can brighten the near rim rather than the whole card. |
| healingRain | Great | Bright mint medical core and cloud communicate restorative rain together, rather than the old lookalike stock spell cloud. Lower drops under the level band do not change its identity. |

</details>
<details>
<summary>All card rarity frames</summary>

| Frame | Rating | Representative card | Observation |
| --- | --- | --- | --- |
| common | Great | scrapBot | Old steel-blue CSS line replaced by blue enamel edges and one small footer round rivet. At native scale top/side blue read cleanly; the neutral gray Level badge covers the low rivet in the collection slot. |
| rare | OK | turret | Old amber CSS line replaced by aqua notches and a pointed down-chevron. Correct packed frame selected, but the legacy orange Level badge directly contradicts the aqua tier and obscures its bottom chevron. |
| epic | Great | hacker | Old thick violet rim is now faceted orchid with a kite/diamond footer. Violet Level badge agrees with the top/side palette; collection footer shape is mostly covered, not lost in the WebP. |
| legendary | OK | cyberYeti | Old teal CSS line replaced by pronounced gold bevel, side ornaments and crown footer. The legacy teal badge fights the new gold edge and obscures the crown. Gold reads especially cleanly in the approved resource and unmasked card. |
| mythic | Great | junkGolem | Rose/aqua corner facets replace the old generic animated spectrum rim. Highest tier remains obvious from the paired saturated edge colors; the gradient Level badge covers the footer spark in collection, but does not clip the subject. |

</details>

### Concept-stage cards (not the live set)

[Revised one-page sheet](https://github.com/gsz9dypv4f-ship-it/Games/pull/102). Readability is judged only on the sheet; no rig, balance, actual-size model or release status is implied. The complete list stays at 12 pending a pick of eight.

<details>
<summary>All 12 revised concepts, idea stage only</summary>

| Concept | Rating | Phone-readability or idea check |
| --- | --- | --- |
| Riftjaw Leviathan | Great | Crystal-backed, broad low head and chomp destination are distinct from flying Wyrm and standing Colossus; one telegraphed lane event. |
| Pinball Punk | Great | Action readable by the contact path, not a second plain brawler. |
| Grudge Gorilla | Great | Catch then return has a first-hit snapshot and a buildup. |
| Wrecking Duchess | Great | Oversized swing and conspicuous profile; area warning needs a clear arc. |
| Checkout Chaos | Great | Trolley-to-two-fighters split is a visible transformation. |
| Mimic Muncher | OK | Strong mouth cue but copied attack needs a separate tell. |
| Boomerang Bakery | Great | Distinct external silhouette and two damaging passes. |
| Bumperworks | OK | Read lateral direction before adding visual detail. |
| Floor Is Lava | Great | Discrete marks then eruptions, not another generic circle. |
| Mutiny Moon | OK | Limit imps and use unmistakable team marks. |
| U-Turn Siren | OK | Reversal needs a short arrow cue; no support effect clutter. |
| Sneakquake | Great | Shoe silhouette and loud landing can be recognized before phone-size details. |

</details>

## Chaos upgrade glyphs, frames and battle effects

[Method and complete evidence](evidence/effects-icons/README.md).

<details>
<summary>All 180 upgrade glyphs</summary>

| Asset | Tier / scale | Rating | Observation |
| --- | --- | --- | --- |
| Scrap Split | rare | Great | twin orange optics with split seam; distinct from clone silhouettes |
| Junk Bomb | epic | Great | large coral blast pushes reading ahead of scraps |
| Assembly Line | legendary | OK | factory conveyor reads as two orange points beneath bezel; enlarge belt segment |
| Scrap Kaiju | unstoppable | Great | bot face with rising bar reads growth rather than duplicate |
| Mirror Plating | rare | Great | angular chrome ricochet ray is easy to trace |
| Hologram Squad | epic | OK | stacked holograms flatten into one turquoise hovercraft; separate discs |
| Cryo Laser | legendary | Great | crystalline fork says cryo at hand size |
| Death Ray | unstoppable | Great | coral elbow laser favors directional strike |
| Uppercut | rare | Great | orange fist and rising blue wedge establish uppercut |
| Bloodthirst | epic | Great | fist plus red heart survives small scale |
| Tag Team | legendary | Great | paired opposing masks readable even without labels |
| Colossal Brawler | unstoppable | OK | oversized fist vs uppercut relies too much on small rings; add broken ground silhouette |
| Spore Trail | rare | Great | green trail underneath purple critter is well separated |
| River Leapers | epic | Great | leap over cyan ripple reads flight across water |
| Hive Mind | legendary | OK | charm heart is small and eye is competing; foreground the heart/transfer |
| Endless Hive | unstoppable | OK | violet hive/green dots remain color-dominant; show exit silhouettes larger |
| Glitch Shot | rare | OK | terminal face reads hacker but slowdown squares are tiny |
| Backdoor | epic | Great | open keypad lock reads breach |
| Mind Control | legendary | Great | cyan controlled eye and orbit make mind read |
| Total Takeover | unstoppable | Fixed | New anchored-lock silhouette is clearer next to Mind Control and Backdoor at 36 px; #108. |
| Rocket Fists | rare | Great | gray angled fist plus orange streaks reads launched punch |
| Jump Jets | epic | Great | orange thrust legs carry the jet motif |
| Siege Mode | legendary | OK | twin barrel plus fort bleeds into small dots; widen target outline |
| Titanfall | unstoppable | OK | chunky titan visible, crater arcs too buried to distinguish drop; simplify to falling plate/ground split |
| Raptor Pounce | rare | Great | eye and golden down arc communicate pounce |
| Stampede | epic | Fixed | Charged dust/footprint silhouette replaces another raptor profile; #108. |
| Twin Raptors | legendary | Great | two opposing raptors readable |
| Apex Predator | unstoppable | OK | green profile reads dinosaur rather than predatory growth; brighten size step |
| Sticky Fists | rare | Great | two green sticky lobes distinguish impact |
| Goo Bomb | epic | Great | skull plus splash reads dropped goo bomb |
| Mitosis | legendary | Great | small bits below giant blob show split, distinct from pair |
| Gelatinous Cube | unstoppable | Great | cube silhouette unmistakeable |
| Ricochet | rare | Great | yellow redirect elbow makes ricochet readable |
| Walker Legs | epic | Great | bootlike undercarriage makes motion distinct |
| Sentry Pair | legendary | Great | two angled chassis read paired sentries |
| Mega Fortress | unstoppable | OK | magenta crown/barrel cluster reads generic turret; enlarge fortress crenellation |
| Aftershock | rare | Great | rose bomb over orange second ring shows aftershock |
| Mirror Bomb | epic | Great | two pink charges on opposite sides of seam distinguish mirror |
| Plasma Field | legendary | Great | charge centered in amber field reads persistent danger |
| Chain Reaction | unstoppable | Great | three separated coral pops read chain reaction |
| Snowball | rare | Great | pale snow projectile and trail read movement |
| Permafrost | epic | Great | pointed ice bank and cyan base read lingering ice |
| Ice Age | legendary | OK | sunken ring and snow dot are subtler than Permafrost; give wider zone edge |
| Absolute Zero | unstoppable | Great | clear high-contrast crystal cross, stronger than Snowball |
| Rift Blast | rare | Great | split-colored paired swirl and burst read rift/blast |
| Haste Gate | epic | Great | green arrow carries Haste Gate message |
| Clone Gate | legendary | Great | paired small silhouettes under cyan arch read duplication |
| Dimension Door | unstoppable | OK | strong portal and orange star, but no visible destination; include second endpoint |
| Plague Rats | rare | Great | rat with virus-green strip has clear plague cue |
| Rat King | epic | Great | crown and opposing eyes read king |
| Infestation | legendary | OK | densely packed eyes in purple cap resemble Rat Tide at 36px; simplify subgroup |
| Rat Tide | unstoppable | Great | layered outward motion and repeated rats read tide, although not instantly if cropped |
| Cluster Rockets | rare | Great | grouped red rockets with distinct trajectories |
| Rocket Jump | epic | Great | lone upright rocket and side thrust reads jump |
| Twin Launchers | legendary | Great | two angular launch rails stand clear |
| Nuke Kid | unstoppable | OK | central rocket plus small orbit resembles Cluster; amplify round blast cap |
| Static Field | rare | Great | centered coil with horizontal bars distinct from storm |
| Arc Chain | epic | Great | lightning joining yellow relay pins reads chain |
| Overload | legendary | Great | high-energy yellow bloom attached to coil reads overload |
| Storm Tower | unstoppable | OK | whirl above tower can read as same static coil; add broad weather arc |
| Meteor Shower | rare | Great | three pink stones/trajectories readable |
| Crater | epic | Great | oval gold crater cup with dark hollow distinct |
| Living Rock | legendary | Great | black-edged coral rock interior reads solid object |
| Extinction Event | unstoppable | OK | extinction overlaps Meteor Shower color; extinction ring thin and can be enlarged |
| Slingshot | rare | Great | transverse pink hook reads slingshot trajectory |
| Implosion | epic | Fixed | New inward-arrows silhouette reads independently of Black Hole; same ID and tier in #108. |
| Warp Lane | legendary | Great | split path and diagonal acceleration marks read lane warp |
| Black Hole | unstoppable | OK | dark middle and magenta edge recognizably space, but visually closest to implosion; stronger crescent lens |
| Frost Breath | rare | Great | cyan breath stream contrasts broad blue muzzle |
| Avalanche | epic | OK | ice rocks and face merge into blizzard palette; enlarge snow mass |
| Blizzard | legendary | Great | circular snowstorm surrounds face with clean frame spacing |
| Ice Fortress | unstoppable | Great | squared icy turrets and face give fortress silhouette |
| Tentacle Slap | rare | Great | bold curled arm communicates slap |
| Eight Arms | epic | Great | repeated tentacles distinct from central slapped arm |
| Mind Flayer | legendary | OK | pink frontal head close to Kraken Brood; control cue too small |
| Kraken Brood | unstoppable | Great | mint brood pods distinguish swarm when viewed with label |
| Rust Spikes | rare | Great | bright peeled orange spikes easy to read |
| Scrapyard | epic | Great | workshop/chain parts silhouette distinct from character |
| Magnet Arm | legendary | Great | horseshoe arm recognizable at 36px |
| Junk Avalanche | unstoppable | OK | thick orange bent plate reads hardware; avalanche needs falling angle/debris |
| Static Scales | rare | Great | crisp broken cyan spark over dragon motif |
| Storm Trail | epic | OK | low-contrast purple motion tail can disappear; increase bright teal stroke |
| Twin Dragons | legendary | Great | two layered wings/head scales visibly double |
| Hurricane | unstoppable | OK | busy cyan forks over magenta crest can read Static Scales; retain broad spiral |
| Gravity Steps | rare | Great | purple approach footprints spaced sufficiently |
| Void Armor | epic | Great | ring shield around bright eye shows armor |
| Event Horizon | legendary | Great | warm-framed concave horizon plus secondary accents marks field |
| World Eater | unstoppable | OK | mouth/teeth are strong visually but small eye distracts; foreground eating arc |
| Night Ravens | rare | OK | small teal spark and dark bird tend to lose silhouette; brighter feather lip |
| Mirror Flock | epic | Great | high-contrast gold crown with opposed wings |
| Elixir Thief | legendary | Great | elixir droplet bright enough to read theft cue |
| Queen of Night | unstoppable | Fixed | Crescent and raven replace the repeated crown; #108. |
| Sonar Bite | rare | Great | clear upright blue shark plus sonar arcs |
| Shark Pack | epic | Great | opposing fins/readable grouping |
| Megalodon | legendary | OK | large shark shape also gives Sonar Bite; simplify away the extra arc and emphasize giant scale |
| Jaws | unstoppable | Great | white angular teeth and white eyes communicate bite |
| Neon Trail | rare | Great | bold neon aerosol with thick trail |
| Healing Mural | epic | Great | health crosses separate healing from neon spray |
| Crew Colors | legendary | Great | three paint caps show crew cleanly |
| Masterpiece | unstoppable | OK | target-star and surrounding specks read generic spark rather than painted panel; use wider painted stroke |
| Ollie Over | rare | Great | curving board path reads ollie |
| Skate Trick | epic | Great | twin mini boards and slash distinct motion |
| Skate Gang | legendary | OK | rounded bright goblin faces merge; localize wheels outside faces |
| Rocket Skates | unstoppable | Great | stretched gold launch trail reads boost |
| Float Away | rare | Great | single bubble drifting along short trail |
| Bubble Walker | epic | Great | two side bubbles around legs indicate walk |
| Bubble Shield | legendary | Great | thick hollow white shield separates defense from bubble spam |
| Bubble Prison | unstoppable | Great | three distinct captured bubbles mark prison state |
| Glow Burst | rare | Great | centered amber burst foreleg/wing readable |
| Firefly Cloud | epic | OK | tiny dots remain hard to count; reduce to three oversized wings/arcs |
| Lightning Bugs | legendary | Great | lightning bars readable against navy |
| Supernova Swarm | unstoppable | Great | coral-orange burst with outer orbit shows higher intensity than regular Glow Burst |
| Spring Stomp | rare | Great | warm stacked coil reads spring push |
| Moon Jump | epic | Great | enormous gold crescent distinct from other pogo motifs |
| Pogo Squad | legendary | Great | grouped triple platforms/boots read squad |
| Meteor Pogo | unstoppable | Great | diagonal orange meteor streak indicates speed/drop |
| Frost Fangs | rare | Great | ice fang accent stands out against ginger head |
| Pack Leader | epic | OK | small outer pack radiating accent disappears; single bold outward chevron |
| Sabre Twins | legendary | Great | two offset ginger faces preserve count |
| Ice Age Hunter | unstoppable | OK | original cat face repeats fangs; distinct jump silhouette needed |
| Smoke Bomb | rare | Great | violet smoke cloud with quiet eyes reads stealth |
| Shadow Clones | epic | Great | visible three frog heads distinct from Smoke Bomb |
| Long Tongue | legendary | Great | extended curl plus pull arrow clear across bezel |
| Shinobi Master | unstoppable | OK | little blue heads disappear into tier edge; boost rear ghost/arrival flash |
| Bass Drop | rare | Great | warm chunky speaker and sound lines readable |
| Mobile DJ | epic | Great | dark wheels contrast cyan plate in Legendary-height slot |
| Dance Floor | legendary | Great | magenta tiled floor silhouette has clear mechanical cue |
| Sonic Boom | unstoppable | OK | orange on hot frame congests speaker and burst; zoom slanted speaker/space shock stripe |
| Banana Peels | rare | Great | yellow peel distinct even at 24px |
| Coconut Barrage | epic | OK | separated warm circles readable as barrage, but no launch angle at 36px |
| Monkey Business | legendary | Great | chimp and elixir vial use clearly differentiated shapes |
| King Chimp | unstoppable | Great | crown/ape mask silhouette robust |
| Tusk Toss | rare | Great | tusk and rising arrow clear |
| Herd | epic | Great | large mammoth plus calf has strong size difference |
| Ice Trail | legendary | Great | pale turquoise pillars and small snowflake read trail |
| Mammoth Stampede | unstoppable | OK | front head and footprint read weaker than Tusk Toss; add lateral streaks, keep hoof |
| Rewind | rare | Great | bright mint plus and curling watch read healing rewind |
| Time Loop | epic | Great | back-throw arrow is visible despite cool frame |
| Overclock | legendary | Great | stacked watch and bolt cleanly indicate overclock |
| Chrono Break | unstoppable | OK | cold glyph within starburst lacks clear freeze cue at 36px; enlarge snowflake |
| Static Horn | rare | Great | horn bolts distinct against Rare cool edge |
| Wrecking Ball | epic | Great | visible heavy pendulum/brown chain differences |
| Endless Charge | legendary | Great | repeat arrow wraps blue head rather than weapon |
| Thunder God | unstoppable | Great | wide violet storm burst makes final rhino readable |
| Ember Trail | rare | Great | staggered golden flames make trail obvious |
| Twin Flames | epic | Great | twin readable bird marks, not a single wing |
| Firestorm | legendary | Great | red cloud and three flame drops differentiate field |
| Eternal Flame | unstoppable | Great | curved orbit and single bird communicate rebirth despite small egg |
| Toxic Spores | rare | Great | green vapor and shroom read venom |
| Fairy Ring | epic | OK | multiplicity clear but Fairy Ring vs Spore Bloom benefits more obvious circular opening |
| Giant Toadstool | legendary | Great | one large orange shroom readable |
| Spore Bloom | unstoppable | Great | central sprout and two small mushrooms clearly opposed to huge single plant |
| Sky Net | rare | Great | icy net diamond and dark web survive size |
| Twin Harpoons | epic | Great | twin angular blue arrows readable |
| Groundbreaker | legendary | Great | angled harpoon plus impact stays distinct |
| Sky Whaler | unstoppable | Great | curving hook pulls into pale ice; clean negative space |
| Polished Plate | rare | Great | classic reflect shield and shine |
| Shield Bash | epic | Great | yellow impact collision reads aggressive shield |
| Hall of Mirrors | legendary | Great | triple purple icons distinguish clones |
| Aegis | unstoppable | Great | mint arch over shield triplet conveys protective aura |
| Packed Snow | rare | Great | ice ball plus track clear |
| Avalanche | epic | OK | blue-white snowflake reads freeze, but thin against similar Chrono Break; optional more severe radial debris |
| Downhill | legendary | Great | clean increasing ball sizes and down arrow |
| Snowball Earth | unstoppable | Great | recognizable icy earth silhouettes |
| Haunting | rare | Great | lavender face and small fear strokes stand out |
| Phase Shift | epic | Great | offset ghosts through large blue bend communicate phase |
| Possession | legendary | Great | possession arrow/orb pink separation good |
| Phantom Legion | unstoppable | Great | twin phantom plus vertical lantern distinct |
| Venom Stingers | rare | Great | yellow body and tapered stinger read envenomation |
| Swarm Season | epic | Great | separation makes group readable |
| Honey Flood | legendary | Great | pale plus is visible over mint honey path |
| Hive Queen | unstoppable | Great | strong crown and visible feet communicate Hive Queen moves |
| Extra Sticky | rare | OK | purple boot plus pause clear with text, but dark central fill approaches background |
| Burning Tar | epic | Great | orange tongues break smoothly above dark tar |
| Twin Pits | legendary | Great | separate diagonal pits readable |
| Swamp Monster | unstoppable | Great | mint goo face rises out of well |
| Sun Shower | rare | OK | mint cloud and puddle read medic, but sun mostly tiny; brighten separate small sun peak |
| Thunder Shower | epic | Great | blue cloud with white electric fork legible |
| Spring Tide | legendary | Great | multiple thick arrows read acceleration |
| Monsoon | unstoppable | Fixed | Slanted rain and healing cross replace the generic rain symbol; #108. |

</details>
<details>
<summary>Four upgrade frames and UNSTOPPABLE sparkle</summary>

| Asset | Tier / scale | Rating | Observation |
| --- | --- | --- | --- |
| frame.rare | — | Great | Rounded cyan crest prominent; stock circle was flat. Tier caption preserved. |
| frame.epic | — | Great | Cut amethyst edge distinct; improve dim purple glyphs instead of entire fill if needed. |
| frame.legendary | — | Great | Gold crest strong. Keep dark keyline around same-gold glyphs. |
| frame.unstoppable | — | Great | Hot magenta double crest distinct; static stays readable beside text. |
| frame.sparkle | — | Great | Normal-motion gold shimmer visibly present on crest at two post-reveal samples; actual SVG request loaded. Reduced-motion comparison shows complete static crest, zero overlay image instances. |

</details>
<details>
<summary>Every reviewed battle effect family</summary>

| Asset | Tier / scale | Rating | Observation |
| --- | --- | --- | --- |
| legacy.explosion | 85×82 old → 126×117 sample | Great | Cream-orange core, thick heat ring and chunky shock clearly improve the procedural flash. |
| legacy.smoke | 16×16 old → 25×19 sample | Great | Lavender puffs read brighter than stock fleck without hiding figures. |
| legacy.fire | 58×47 old → 80×79 base Nova | OK | Warm clear flame; head-on opaque standing outline can read as a logo. |
| legacy.ice | 94×82 old → 105×98 sample | Great | Pale rim and vertical facets read quickly; bright center only briefly reduces texture. |
| legacy.electricity | 39×15 old → 72×59 Wyrm target impact | Great | White fork survives grass where stock trail was thin; short target accent. |
| legacy.magic | 26×24 old → 92×79 Portal | OK | Magenta/mint sweep strong; centered star and full ring still risk sticker if held. |
| legacy.hit | 26×25 stock at 100 ms | Great | Warm stock spark stays below signature scale; sharper approved alternate not in current runtime. |
| legacy.deploy-dust | 44×36 stock at 350 ms | OK | Stock blue circle more prominent than approved cream dust, resembles team mark. |
| legacy.death-poof | 40×33 stock at 210 ms | OK | White puffs and team ring read but overlap smoke; rounded approved puff not in runtime. |
| large.meteor-extinction | 213×157 old peak → 218×206 sample; 254px canvas | Great | Broad amber ring and debris are full-impact size. White-hot hold must be brief. |
| large.freeze-absolute-zero | 152×115 old peak → 172×158 sample; 206px canvas | Great | Cyan dome and crystal teeth have a broad, clean silhouette. |
| large.rebirth-original | 82×65 old peak → 96×92 sample; 112px canvas | OK | Bigger but generic fire drop undersells a named Mythic. |
| large.gravity | 76×62 old peak → 103×87 sample; 117px canvas | OK | Pink bright star increases impact, but reads nearly like ordinary Portal. |
| large.tempest-original | 74×97 old peak → 128×111 sample; 146px canvas | Great | Wide fork trail does not obscure landing dragon as much as #105 bolt. |
| mythic.ink | Frame 8 at .89 opacity | Fixed | Center lets Octo's body show through; overall spread preserved on real cast (#105). |
| mythic.scrap | Frame 25 at .97 opacity | Great | Interlocking zinc-and-gold plates preserve a transparent central window and caster's team mark, unlike flat baseline shimmer. |
| mythic.tempest | Frame 37 at .97 opacity | Fixed | Translucent bolt center no longer fully covers the Wyrm; full outer bolt/ground reach kept (#105). |
| mythic.black-hole | Frame 54 at .76 opacity | Fixed | Softened central overlay while preserving crisp accretion rim; #105. |
| mythic.rebirth | Frame 72 at .91 opacity | Fixed | Caster reads through the center beneath vivid wings; #105. |
| mythic.unstoppable-aura | One aura draw; static and animated fixtures | Fixed | Wider brighter hollow cues for small ground actors, unchanged blue/red markers; #105. |

</details>

## Branding, chests, Trophy Road, unlocks and rewards

[Method and complete evidence](evidence/brand-rewards/README.md).

<details>
<summary>All brand, chest, reward and progression assets</summary>

| Category | Asset | Rating | Status | Observation |
| --- | --- | --- | --- | --- |
| Brand | Arcade Portal logo | Great | Art-only | Approved / vector + 640×386, 1280×772 PNGs |
| Brand | Collision Pop logo | OK | Art-only | Not selected alternate |
| Brand | Match Ticket logo | OK | Art-only | Not selected alternate |
| Brand | Yeti regular icons | Fixed | Image files corrected in #109; in-browser boot is separate | 192×192 / 512×512, clear 64px face |
| Brand | Yeti maskable + touch | Fixed | Image files corrected in #109; in-browser boot is separate | 512×512 and 180×180 opaque; 199.62px radial safety |
| Brand | Yeti favicon | Fixed | Image files corrected in #109; in-browser boot is separate | 32×32 PNG, separate SVG and 16×16 proof |
| Brand | Loading illustration + 15 iOS launch PNGs | Fixed | Image files corrected in #109; in-browser boot is separate | 780×1690 WebP plus all 15 size variants, enumerated in review |
| Chest | Wooden (slots, closed, 8 opening, settled, reveals, summary) | Great | Runtime pack and respective native #94 proof | Honey wood / bright latch; distinguish barrel from gold |
| Chest | Silver (slots, closed, 8 opening, settled, reveals, summary) | OK | Runtime pack and respective native #94 proof | Frost-blue, small seal soft at slot scale |
| Chest | Gold (slots, closed, 8 opening, settled, reveals, summary) | OK | Runtime pack and respective native #94 proof | Warm amber ridge and green lock hold |
| Chest | Legendary (slots, closed, 8 opening, settled, reveals, summary) | OK | Runtime pack and respective native #94 proof | Violet/gold compass jewel adds identity |
| Chest | Chaos (slots, closed, 8 opening, settled, reveals, summary) | OK | Runtime pack and respective native #94 proof | Teal/coral horns remain distinct even on purple reveal |
| Chest | Empty slot | Great | Runtime | Disabled with a plain label, no picture |
| Chest | Heavy first-open burst / reduced motion | OK | Runtime legacy effect, not changed | Software gaps and incomplete reduced motion; physical iPhone scope |
| Reward | Coin | Great | Runtime 128×128 pack | Amber bolt, strong reveal/summary |
| Reward | Gem | Great | Runtime 128×128 pack | Green faceted reward, only shown when awarded |
| Reward | Trophy | Great | Runtime 128×128 pack | Gold trophy reads in profile/road |
| Reward | Gold crown | Great | Runtime 128×128 pack | Gold default / results |
| Reward | Blue crown | Great | Runtime 128×128 pack | Fixed blue team |
| Reward | Red crown | Great | Runtime 128×128 pack | Fixed red team |
| Reward | Elixir drop | Great | Art only / pack key; existing HUD unaffected | New 128×128 pack art stays unused by HUD |
| Road pair | Sunny Park | Great | Art only — not actual Road | 600×224 + 720×720 + vector crest. 0 starter, river/entry garden |
| Road pair | Neon Rooftop | Great | Art only — not actual Road | 600×224 + 720×720 + vector crest. 400, purple sky and cyan rim |
| Road pair | Junkyard | Great | Art only — not actual Road | 600×224 + 720×720 + vector crest. 1,000, amber crane |
| Road pair | Alien World | Great | Art only — not actual Road | 600×224 + 720×720 + vector crest. 2,000, purple and acid green crystal |
| Road pair | Lab | Great | Art only — not actual Road | 600×224 + 720×720 + vector crest. 3,500, bright teal reactor |
| Road tile | coins | Fixed | Fixed in art-only #106, not in runtime | Current star vs live lightning; now corrected. |
| Road tile | gems | Great | Art only — 128×128 standalone SVG | Faceted green contrast at 36/48 |
| Road tile | chest.silver | Great | Art only — 128×128 standalone SVG | Cold blue and silver easy to identify |
| Road tile | chest.gold | Great | Art only — 128×128 standalone SVG | Warm gold strongly distinct from silver |
| Road tile | chest.legendary | Fixed | Fixed in art-only #106, not in runtime | Teal vs live purple/gold compass; now corrected. |
| Road tile | chest.chaos | Fixed | Fixed in art-only #106, not in runtime | Purple vs live teal/coral horns; now corrected. |
| Road tile | back.bolt | Great | Art only — 128×128 standalone SVG | Large amber bolt |
| Road tile | back.circuit | Great | Art only — 128×128 standalone SVG | Teal circuit routing silhouette |
| Road tile | back.lab | Great | Art only — 128×128 standalone SVG | Amber science hazard glyph |
| Road tile | skin.gold | Great | Art only — 128×128 standalone SVG | Yellow-gold silhouette |
| Road tile | skin.neon | Great | Art only — 128×128 standalone SVG | Violet and cyan distinguish tower skin |
| Road tile | skin.alien | Great | Art only — 128×128 standalone SVG | Lime-capped tower skin |
| Road tile | arena.sunny | Great | Art only — 128×128 standalone SVG | Sunny marker is starter only, never earned |
| Road tile | arena.neon | Great | Art only — 128×128 standalone SVG | Purple/cyan roof silhouette |
| Road tile | arena.junkyard | Great | Art only — 128×128 standalone SVG | Crane and cog |
| Road tile | arena.alien | Great | Art only — 128×128 standalone SVG | Purple crystal and green frame |
| Road tile | arena.lab | Great | Art only — 128×128 standalone SVG | Blue outline and acid green reactor |

</details>
<details>
<summary>Chest opening image register</summary>

| Chest | Pose/frame | Asset rating | Evidence |
| --- | --- | --- | --- |
| wooden | closed | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| wooden | frame-1 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| wooden | frame-2 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| wooden | frame-3 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| wooden | frame-4 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| wooden | frame-5 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| wooden | frame-6 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| wooden | frame-7 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| wooden | frame-8 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| silver | closed | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| silver | frame-1 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| silver | frame-2 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| silver | frame-3 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| silver | frame-4 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| silver | frame-5 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| silver | frame-6 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| silver | frame-7 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| silver | frame-8 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| gold | closed | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| gold | frame-1 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| gold | frame-2 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| gold | frame-3 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| gold | frame-4 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| gold | frame-5 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| gold | frame-6 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| gold | frame-7 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| gold | frame-8 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| legendary | closed | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| legendary | frame-1 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| legendary | frame-2 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| legendary | frame-3 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| legendary | frame-4 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| legendary | frame-5 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| legendary | frame-6 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| legendary | frame-7 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| legendary | frame-8 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| chaos | closed | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| chaos | frame-1 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| chaos | frame-2 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| chaos | frame-3 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| chaos | frame-4 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| chaos | frame-5 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| chaos | frame-6 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| chaos | frame-7 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |
| chaos | frame-8 | Great | Decoded native art; every hinge frame was also selected by the real opening sequence. |

</details>

## UI assets and screens

[Method and complete evidence](evidence/ui/README.md).

[Full UI inventory, with art and runtime verification separate](evidence/ui/ui-asset-register.csv). 318 graded items; 162 documentation, licences, old references or non-assets recorded separately. An approved art grade is not a production integration grade; see same-width comparisons.

<details>
<summary>Font (1)</summary>

| Asset | Art rating | Runtime verification | Notes |
| --- | --- | --- | --- |
| home/fonts/Fredoka-VF.ttf | Great | Current hosted index requests Lilita One and Nunito | Fredoka target remains a display-face handoff, not current font evidence. |

</details>
<details>
<summary>Style tokens or timing specification (4)</summary>

| Asset | Art rating | Runtime verification | Notes |
| --- | --- | --- | --- |
| BRIGHT-TOY-ENAMEL.md | Great | Not verified individually in runtime | Review only: no UI styling or motion changed. |
| dialogs/tokens.json | Great | Not verified individually in runtime | Review only: no UI styling or motion changed. |
| interface-kit/tokens.json | Great | Not verified individually in runtime | Review only: no UI styling or motion changed. |
| motion/motion.json | Great | Not verified individually in runtime | Review only: no UI styling or motion changed. |

</details>
<details>
<summary>UI component (146)</summary>

| Asset | Art rating | Runtime verification | Notes |
| --- | --- | --- | --- |
| battle-dialogs/assets/badge-alert | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/button-blue | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/button-gold | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/button-mint | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/button-neutral | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/button-red | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-bot | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-chat | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-check | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-gear | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-gg | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-grr | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-laugh | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-leave | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-link | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-person | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-ping | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-shield | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-sound | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-swords | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-warn | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-wifi | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/icon-wow | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/panel-cream | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/room-code-cell | Great | Not verified individually in runtime |  |
| battle-dialogs/assets/spinner-link | Great | Not verified individually in runtime |  |
| battle/bright-assets/card-default | Great | Not verified individually in runtime |  |
| battle/bright-assets/card-empty | Great | Not verified individually in runtime |  |
| battle/bright-assets/card-epic | Great | Not verified individually in runtime |  |
| battle/bright-assets/card-legendary | Great | Not verified individually in runtime |  |
| battle/bright-assets/card-rare | Great | Not verified individually in runtime |  |
| battle/bright-assets/card-selected | Great | Not verified individually in runtime |  |
| battle/bright-assets/card-unaffordable | OK | Not verified individually in runtime | Muted by design; retain explicit unavailable state rather than relying on desaturation alone. |
| battle/bright-assets/elixir-cost | Great | Not verified individually in runtime |  |
| battle/bright-assets/elixir-cost-muted | Great | Not verified individually in runtime |  |
| battle/bright-assets/elixir-meter-track | Great | Not verified individually in runtime |  |
| battle/bright-assets/elixir-segment-empty | Great | Not verified individually in runtime |  |
| battle/bright-assets/elixir-segment-full | Great | Not verified individually in runtime |  |
| battle/bright-assets/hand-tray | Great | Not verified individually in runtime |  |
| battle/bright-assets/icon-bolt | Great | Not verified individually in runtime |  |
| battle/bright-assets/icon-crown | Great | Not verified individually in runtime |  |
| battle/bright-assets/icon-emote | Great | Not verified individually in runtime |  |
| battle/bright-assets/icon-settings | Great | Not verified individually in runtime |  |
| battle/bright-assets/icon-trophy | Great | Not verified individually in runtime |  |
| battle/bright-assets/level-blue | Great | Not verified individually in runtime |  |
| battle/bright-assets/level-red | Great | Not verified individually in runtime |  |
| battle/bright-assets/next-slot | Great | Not verified individually in runtime |  |
| battle/bright-assets/opponent-plate | Great | Not verified individually in runtime |  |
| battle/bright-assets/score-blue | Great | Not verified individually in runtime |  |
| battle/bright-assets/score-red | Great | Not verified individually in runtime |  |
| battle/bright-assets/timer-plate | Great | Not verified individually in runtime |  |
| battle/bright-assets/tower-health-fill-blue | Great | Not verified individually in runtime |  |
| battle/bright-assets/tower-health-fill-red | Great | Not verified individually in runtime |  |
| battle/bright-assets/tower-health-track | Great | Not verified individually in runtime |  |
| battle/bright-assets/utility-button | Great | Not verified individually in runtime |  |
| chaos-offer/assets/choice-epic | Great | Not verified individually in runtime |  |
| chaos-offer/assets/choice-legendary | Great | Not verified individually in runtime |  |
| chaos-offer/assets/choice-rare | Great | Not verified individually in runtime |  |
| chaos-offer/assets/choice-unstoppable | Great | Not verified individually in runtime |  |
| chaos-offer/assets/header-chaos-crest | Great | Not verified individually in runtime |  |
| chaos-offer/assets/icon-well-epic | Great | Not verified individually in runtime |  |
| chaos-offer/assets/icon-well-legendary | Great | Not verified individually in runtime |  |
| chaos-offer/assets/icon-well-rare | Great | Not verified individually in runtime |  |
| chaos-offer/assets/icon-well-unstoppable | Great | Not verified individually in runtime |  |
| chaos-offer/assets/offer-shell | Great | Not verified individually in runtime |  |
| chaos-offer/assets/offer-shell-unstoppable | Great | Not verified individually in runtime |  |
| chaos-offer/assets/offer-timer-track | OK | Not verified individually in runtime |  |
| chaos-offer/assets/tier-epic | Great | Not verified individually in runtime |  |
| chaos-offer/assets/tier-legendary | Great | Not verified individually in runtime |  |
| chaos-offer/assets/tier-rare | Great | Not verified individually in runtime |  |
| chaos-offer/assets/tier-unstoppable | Great | Not verified individually in runtime |  |
| dialogs/assets/button-blue | Great | Not verified individually in runtime |  |
| dialogs/assets/button-gold | Great | Not verified individually in runtime |  |
| dialogs/assets/button-mint | Great | Not verified individually in runtime |  |
| dialogs/assets/button-muted | Great | Not verified individually in runtime |  |
| dialogs/assets/button-pink | Great | Not verified individually in runtime |  |
| dialogs/assets/dialog-states | Great | Not verified individually in runtime | Source board, not an extra runtime state. |
| dialogs/assets/field-base | Great | Not verified individually in runtime |  |
| dialogs/assets/field-disabled | Great | Not verified individually in runtime |  |
| dialogs/assets/field-error | Great | Not verified individually in runtime |  |
| dialogs/assets/field-focus | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-check | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-close | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-coin | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-copy | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-friends | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-gem | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-gift | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-id | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-info | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-pen | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-spin | OK | Not verified individually in runtime | Thin pale art must be used with a contrasting substrate and live status text. |
| dialogs/assets/icon-trophy | Great | Not verified individually in runtime |  |
| dialogs/assets/icon-warn | Great | Not verified individually in runtime |  |
| dialogs/assets/panel-9slice | Great | Not verified individually in runtime |  |
| dialogs/assets/panel-header-9slice | Great | Not verified individually in runtime |  |
| interface-kit/battle-gold-focus | Great | Not verified individually in runtime |  |
| interface-kit/battle-gold-normal | Great | Not verified individually in runtime |  |
| interface-kit/battle-gold-pressed | Great | Not verified individually in runtime |  |
| interface-kit/confirm-danger-normal | Great | Not verified individually in runtime |  |
| interface-kit/disabled-normal | OK | Not verified individually in runtime | Intentionally low emphasis; still needs readable disabled label in app. |
| interface-kit/panel-enamel | Great | Not verified individually in runtime |  |
| interface-kit/primary-blue-focus | Great | Not verified individually in runtime |  |
| interface-kit/primary-blue-normal | Great | Not verified individually in runtime |  |
| interface-kit/primary-blue-pressed | Great | Not verified individually in runtime |  |
| interface-kit/secondary-teal-normal | Great | Not verified individually in runtime |  |
| match-states/assets/boot-message-lozenge | Great | Not verified individually in runtime |  |
| match-states/assets/boot-progress-fill | OK | Not verified individually in runtime | Thin pale art must be used with a contrasting substrate and live status text. |
| match-states/assets/boot-progress-shell | Great | Not verified individually in runtime |  |
| match-states/assets/boot-spark | Great | Not verified individually in runtime |  |
| match-states/assets/boot-tip-shell | Great | Not verified individually in runtime |  |
| match-states/assets/results-button-locked | Great | Not verified individually in runtime |  |
| match-states/assets/results-button-primary | Great | Not verified individually in runtime |  |
| match-states/assets/results-button-secondary | Great | Not verified individually in runtime |  |
| match-states/assets/results-context-strip | Great | Not verified individually in runtime |  |
| match-states/assets/results-crown-card-ally | Great | Not verified individually in runtime |  |
| match-states/assets/results-crown-card-rival | Great | Not verified individually in runtime |  |
| match-states/assets/results-crown-earned | Great | Not verified individually in runtime |  |
| match-states/assets/results-crown-empty | Great | Not verified individually in runtime |  |
| match-states/assets/results-crown-rival-earned | Great | Not verified individually in runtime |  |
| match-states/assets/results-frame | Great | Not verified individually in runtime |  |
| match-states/assets/results-medal-defeat | Great | Not verified individually in runtime |  |
| match-states/assets/results-medal-draw | Great | Not verified individually in runtime |  |
| match-states/assets/results-medal-victory | Great | Not verified individually in runtime |  |
| match-states/assets/results-quest-chip | Great | Not verified individually in runtime |  |
| match-states/assets/results-reward-slot | Great | Not verified individually in runtime |  |
| match-states/assets/results-rewards-tray | Great | Not verified individually in runtime |  |
| match-states/assets/results-team-ally | Great | Not verified individually in runtime |  |
| match-states/assets/results-team-rival | Great | Not verified individually in runtime |  |
| match-states/assets/reward-trophy | Great | Not verified individually in runtime |  |
| match-states/assets/reward-xp | Great | Not verified individually in runtime |  |
| rewards/assets/reveal-frame-common | Great | Not verified individually in runtime |  |
| rewards/assets/reveal-frame-epic | Great | Not verified individually in runtime |  |
| rewards/assets/reveal-frame-god | OK | Not verified individually in runtime | Rare and God use near-identical amber silhouettes at compact sizes; pair with explicit tier text or meaningfully different crest. |
| rewards/assets/reveal-frame-legendary | Great | Not verified individually in runtime |  |
| rewards/assets/reveal-frame-mythic | Great | Not verified individually in runtime |  |
| rewards/assets/reveal-frame-rare | OK | Not verified individually in runtime | Rare and God use near-identical amber silhouettes at compact sizes; pair with explicit tier text or meaningfully different crest. |
| rewards/assets/reward-action-gold | Great | Not verified individually in runtime |  |
| rewards/assets/rewards-stage-opening | Great | Not verified individually in runtime |  |
| rewards/assets/rewards-stage-reveal | Great | Not verified individually in runtime |  |
| settings/assets/blue-sheet | Great | Not verified individually in runtime |  |
| settings/assets/blue-toggle | Great | Not verified individually in runtime |  |
| settings/assets/cream-inset | Great | Not verified individually in runtime |  |
| settings/assets/gold-button | Great | Not verified individually in runtime |  |
| settings/assets/mint-slider | Great | Not verified individually in runtime |  |
| settings/assets/settings-icons | Great | Not verified individually in runtime | Sprite print; individual glyphs assessed from settings composition, not an app hookup. |

</details>
<details>
<summary>UI cue (6)</summary>

| Asset | Art rating | Runtime verification | Notes |
| --- | --- | --- | --- |
| motion/battle-sheen-atlas | Great | Runtime animation not verified | Use static reduced-motion fallback. |
| motion/battle-sheen-preview | Great | Runtime animation not verified | Use static reduced-motion fallback. |
| motion/loading-spark-atlas | Great | Runtime animation not verified | Use static reduced-motion fallback. |
| motion/loading-spark-preview | Great | Runtime animation not verified | Use static reduced-motion fallback. |
| motion/ready-chest-atlas | Great | Runtime animation not verified | Use static reduced-motion fallback. |
| motion/ready-chest-preview | Great | Runtime animation not verified | Use static reduced-motion fallback. |

</details>
<details>
<summary>UI screen or state reference (64)</summary>

| Asset | Art rating | Runtime verification | Notes |
| --- | --- | --- | --- |
| battle-dialogs/sources/emotes-open | Great | Not verified individually in runtime |  |
| battle-dialogs/sources/emotes-team-open | Great | Not verified individually in runtime |  |
| battle-dialogs/sources/friend-room-waiting | Great | Not verified individually in runtime |  |
| battle-dialogs/sources/invite-2v2-open | Great | Not verified individually in runtime |  |
| battle-dialogs/sources/invite-open | Great | Not verified individually in runtime |  |
| battle-dialogs/sources/leave-confirm | Great | Not verified individually in runtime |  |
| battle-dialogs/sources/match-options-open | Great | Not verified individually in runtime |  |
| battle-dialogs/sources/reconnect-peer | Great | Not verified individually in runtime |  |
| battle-dialogs/sources/reconnect-self | Great | Not verified individually in runtime |  |
| battle-dialogs/sources/team-room-guest | Great | Not verified individually in runtime |  |
| battle-dialogs/sources/team-room-host | Great | Not verified individually in runtime |  |
| battle-dialogs/sources/team-room-invite-picker | Great | Not verified individually in runtime |  |
| battle/battle-current-dark-bright | Great | Not verified individually in runtime |  |
| battle/battle-sunny-park-bright | Great | Not verified individually in runtime |  |
| chaos-offer/chaos-offer-epic | Great | Not verified individually in runtime |  |
| chaos-offer/chaos-offer-legendary | Great | Not verified individually in runtime |  |
| chaos-offer/chaos-offer-rare | Great | Not verified individually in runtime |  |
| chaos-offer/chaos-offer-unstoppable | Great | Not verified individually in runtime |  |
| deck/card-info-target | Great | Not verified individually in runtime |  |
| deck/card-state-study | Great | Not verified individually in runtime |  |
| deck/collection-target | Great | Not verified individually in runtime |  |
| deck/deck-target | Great | Not verified individually in runtime |  |
| dialogs/buy-coins-target | Great | Not verified individually in runtime |  |
| dialogs/buy-confirm-target | Great | Not verified individually in runtime |  |
| dialogs/buy-error-target | Great | Not verified individually in runtime |  |
| dialogs/code-entry-target | Great | Not verified individually in runtime |  |
| dialogs/code-error-target | Great | Not verified individually in runtime |  |
| dialogs/code-redeemed-target | Great | Not verified individually in runtime |  |
| dialogs/friends-empty-target | Great | Not verified individually in runtime |  |
| dialogs/loading-start-target | OK | Not verified individually in runtime | Competing loader treatments; retain Match States character composition as preferred. |
| dialogs/loading-target | OK | Not verified individually in runtime | Competing loader treatments; retain the Match States character composition as preferred. |
| dialogs/name-change-target | Great | Not verified individually in runtime |  |
| dialogs/name-cooldown-target | Great | Not verified individually in runtime |  |
| dialogs/name-first-target | Great | Not verified individually in runtime |  |
| dialogs/name-validation-target | Great | Not verified individually in runtime |  |
| dialogs/profile-populated-target | Great | Not verified individually in runtime |  |
| dialogs/profile-target | Great | Not verified individually in runtime |  |
| final-art-integration/card-info-final-art | Great | Not verified individually in runtime |  |
| final-art-integration/collection-final-art | Great | Not verified individually in runtime |  |
| final-art-integration/deck-final-art | Great | Not verified individually in runtime |  |
| final-art-integration/shop-final-art | Great | Not verified individually in runtime |  |
| friends/friends-2v2-picker | Great | Not verified individually in runtime |  |
| friends/friends-2v2-room | Great | Not verified individually in runtime |  |
| friends/friends-add | Great | Not verified individually in runtime |  |
| friends/friends-empty | Great | Not verified individually in runtime |  |
| friends/friends-filled | Great | Not verified individually in runtime |  |
| friends/friends-profile | Great | Not verified individually in runtime |  |
| home/chest-ready-storyboard | Great | Not verified individually in runtime |  |
| home/home-target | Great | Current hosted home compared, layout mismatch documented. |  |
| match-states/loading-bright | Great | Not verified individually in runtime |  |
| match-states/results-defeat-bright | Great | Not verified individually in runtime |  |
| match-states/results-draw-bright | Great | Not verified individually in runtime |  |
| match-states/results-victory-bright | Great | Not verified individually in runtime |  |
| progression/shop-continued | OK | Not verified individually in runtime | Strong separation, but still validate narrow 3-up card names with long live copy. |
| progression/shop-target | Great | Not verified individually in runtime |  |
| progression/trophy-road-target | OK | Current local UI fixture geometry checked, art is not the runtime layout. | Bright template still needs long arena names and explicit action-space pressure check. |
| rewards/card-reveal-target | Great | Not verified individually in runtime |  |
| rewards/chest-opened-keyframe | Great | Not verified individually in runtime |  |
| rewards/chest-opening-target | Great | Not verified individually in runtime |  |
| rewards/legendary-reveal-target | Great | Not verified individually in runtime |  |
| rewards/rewards-summary-target | Great | Not verified individually in runtime |  |
| settings/settings-emotes | Great | Not verified individually in runtime |  |
| settings/settings-play | Great | Not verified individually in runtime |  |
| settings/settings-save | Great | Not verified individually in runtime |  |

</details>
<details>
<summary>UI symbol (97)</summary>

| Asset | Art rating | Runtime verification | Notes |
| --- | --- | --- | --- |
| deck/card-frames.svg#cost-gem | Great | Not verified individually in runtime |  |
| deck/card-frames.svg#deck-shell | Great | Not verified individually in runtime |  |
| deck/card-frames.svg#nav-shell | Great | Not verified individually in runtime |  |
| deck/card-frames.svg#progress-blocked | Great | Not verified individually in runtime |  |
| deck/card-frames.svg#progress-ready | Great | Not verified individually in runtime |  |
| deck/card-frames.svg#sheet-shell | Great | Not verified individually in runtime |  |
| deck/card-frames.svg#tile-common | Great | Not verified individually in runtime |  |
| deck/card-frames.svg#tile-epic | Great | Not verified individually in runtime |  |
| deck/card-frames.svg#tile-god | OK | Not verified individually in runtime | Rare and God use near-identical amber silhouettes at compact sizes; pair with explicit tier text or meaningfully different crest. |
| deck/card-frames.svg#tile-legendary | Great | Not verified individually in runtime |  |
| deck/card-frames.svg#tile-mythic | Great | Not verified individually in runtime |  |
| deck/card-frames.svg#tile-rare | OK | Not verified individually in runtime | Rare and God use near-identical amber silhouettes at compact sizes; pair with explicit tier text or meaningfully different crest. |
| deck/deck-detail-icons.svg#close | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#cycle | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#drop | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#flame | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#hp | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#ice | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#pin | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#range | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#shield | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#spark | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#swap | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#target | Great | Not verified individually in runtime |  |
| deck/deck-detail-icons.svg#up | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-back | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-battle | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-bolt | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-bot | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-cards | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-check | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-close | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-down | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-flag | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-link | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-mail | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-next | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-people | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-plus | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-quests | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-share | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-shop | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-timer | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-trophy | Great | Not verified individually in runtime |  |
| friends/friends-assets.svg#i-user | Great | Not verified individually in runtime |  |
| home/home-icons.svg#battle | Great | Current hosted home compared, layout mismatch documented. |  |
| home/home-icons.svg#bolt | Great | Not verified individually in runtime |  |
| home/home-icons.svg#chaos-mark | Great | Not verified individually in runtime |  |
| home/home-icons.svg#chevron | Great | Not verified individually in runtime |  |
| home/home-icons.svg#clock | Great | Not verified individually in runtime |  |
| home/home-icons.svg#coin | Great | Not verified individually in runtime |  |
| home/home-icons.svg#deck | Great | Not verified individually in runtime |  |
| home/home-icons.svg#empty | Great | Not verified individually in runtime |  |
| home/home-icons.svg#friends | Great | Not verified individually in runtime |  |
| home/home-icons.svg#gear | Great | Not verified individually in runtime |  |
| home/home-icons.svg#gem | Great | Not verified individually in runtime |  |
| home/home-icons.svg#level | Great | Not verified individually in runtime |  |
| home/home-icons.svg#lock | Great | Not verified individually in runtime |  |
| home/home-icons.svg#modes | Great | Not verified individually in runtime |  |
| home/home-icons.svg#quests | Great | Not verified individually in runtime |  |
| home/home-icons.svg#shop | Great | Not verified individually in runtime |  |
| home/home-icons.svg#trophy | Great | Not verified individually in runtime |  |
| home/home-surfaces.svg#blue-button | Great | Not verified individually in runtime |  |
| home/home-surfaces.svg#blue-slot | Great | Not verified individually in runtime |  |
| home/home-surfaces.svg#brass-button | Great | Not verified individually in runtime |  |
| home/home-surfaces.svg#empty-slot | Great | Not verified individually in runtime |  |
| home/home-surfaces.svg#gold-slot | Great | Not verified individually in runtime |  |
| home/home-surfaces.svg#mint-slot | Great | Not verified individually in runtime |  |
| home/home-surfaces.svg#nav-shell | Great | Current hosted home compared, layout mismatch documented. |  |
| progression/assets/progression-sprites.svg#battle | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#blue-button | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#blue-slot | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#bolt | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#brass-button | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#chaos-mark | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#chevron | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#clock | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#coin | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#coin-pile | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#deck | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#empty | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#empty-slot | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#friends | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#gear | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#gem | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#gold-slot | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#level | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#lock | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#mint-slot | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#modes | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#nav-shell | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#quests | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#road-check | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#road-unlocked | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#shop | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#tower-skin | Great | Not verified individually in runtime |  |
| progression/assets/progression-sprites.svg#trophy | Great | Not verified individually in runtime |  |

</details>
