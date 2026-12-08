# Art review after Claude's preview integration

**Preview source:** `1c666cb766975a118c8f1a82e29cf9fe9f9b656f`. **Reference:** [the approved Bright Toy Enamel comparisons and original review](../art-review.md). Those older pictures and findings describe their original checkout; they are not the current runtime.

The prerequisite is in preview history, not inferred from similarly titled art PRs. Claude's UI commits `b21d6ca`, `934b0fd`, `12f56c7`, and follow-up `e186358` are ancestors of this checkout. They change the real interface stylesheet, kit, Menus, HUD, reward presenters, and loading markup. Claude's `1b2a8f9` wired eighteen selected High/Low packs to the production model manifest and renderer, and `5ed8158` pinned all 37 roster decisions. Art-source PRs #89 and #92 merged to **main**; the separate runtime integration above is what passed the preview prerequisite. #116 and #117 remain separate open review work and are not needed to establish Claude's original integration.

**How to read the proof.** The 390×845 iPhone-width and 1366×768 Chromebook-format cases are emulated software Chromium, not physical hardware or performance data. The wide game stage is 460.8 CSS px, centered; sheets crop only the surrounding desktop, not the game. The Menu captures are the freshly built production app with synthetic profile data and network blocked. Unsupported remote interactions are exercised only in production component fixtures with inert states. Mockups are design references, not evidence of an implemented state. No test changed a real profile, bought anything, invited anyone, or joined a live room.

## Changed only where still broken

| Visual problem | Before | After |
| --- | --- | --- |
| Settings heading nearly filled-in with navy | Generic sheet heading rule overrode the approved cream face but left the heavy outline. Runtime foreground was rgb(27, 53, 94) at both sizes. | The specific enamel title keeps its intended rgb(255, 244, 215) cream face, with the same navy keyline, navigation and reachable close. |
| Deck and Collection names cut off | 23 of 47 rendered title instances at 390 width and 13 of 47 at Chromebook width extended beyond their own name band by more than 1.6px. Examples: Street Brawler, Plasma Bomb and Woolly Mammoth. | 0 of 47 at both widths. Long names use two balanced rows in the existing band; no portrait, rarity, cost, progression marker, action, or accessible name was replaced. |
| Daily Deal info mark obscured long card names | A valid test inventory generated the actual Street Brawler/Woolly Mammoth deals. The visual info mark overlapped each title's text box by 81px² on iPhone, and up to 74.53px² on Chromebook. | Both intersections are zero at both sizes. Three equal columns and flexible title copy are retained; the info control keeps its separate action and existing expanded touch area. |

[Matched iPhone changes](css-fixes-iphone-before-after.jpg) · [Matched Chromebook changes](css-fixes-chromebook-before-after.jpg) · [Measurements](layout-summary.json)

## Already fixed: reviewed without rewriting

| Original checklist area | Fresh runtime result |
| --- | --- |
| Boot, home and navigation | Approved wordmark/launch illustration, enamel field, readable nav, grouped header and chest states. Real Sunny Park diorama in the production Home screen. |
| Deck, collection, card info and Shop | Framed portraits, live progress/cost, boxed rotating model with its feet in view, Shop medallions and virtual-currency confirmation present. Only the name and badge collisions above needed changes. |
| Trophy Road | Painted cards and arena plaque visible. On phone, Neon Claim is 44px tall, separated from the card strip by 8px, and the banner starts below the action. No rework of claims or rail. |
| Settings and social | Play, Emotes and Save are present. Both 2v2 choices for maximum-length synthetic names are 52.5px tall and remain fully in view on both sizes. Filled Friends, invites, waiting, room lobby, versus, profile/name forms and confirmed online results captured without any outbound actions. |
| Chest reveal | Separate ready/Open and reveal actions, visible summary, real reward ordering and preserved Continue/Done flow exercised. No reward or inventory logic was edited. |
| Main battle UI and roster | Production Sunny Medium and shipped 3D assets, not a mockup. Individual tier/state coverage follows in the linked battle and roster sheets. Names, fixture placements and clock values do not represent balances or real matches. |

- Current menu screens: [iPhone](fresh-menus-iphone.jpg) · [Chromebook](fresh-menus-chromebook.jpg).
- Synthetic conditional/social screens: [iPhone](fresh-conditional-iphone.jpg) · [Chromebook](fresh-conditional-chromebook.jpg).
- Battle/HUD, offers, results and roster: [iPhone battle](fresh-battle-iphone.jpg) · [Chromebook battle](fresh-battle-chromebook.jpg) · [iPhone roster](fresh-roster-iphone.jpg) · [Chromebook roster](fresh-roster-chromebook.jpg).
- Unmerged visual work deliberately not pulled into this review: Battle Moments #123, Mythic effects #105, accessibility #124 and separate new card/Forgeframe runtime #116–117. No changes to game state, audio, controls, motion policy, arenas or model selection.

## Verification

- [Approved target vs current phone layout](approved-vs-preview-iphone.jpg) at matched crop scale: Home, Deck, Trophy Road and Settings.
- [Verification receipt](verification.json): 19 menu snapshots, 14 conditional social/commerce states and 12 battle states per size. The lower Shop snapshot uses the same native production scroll layout in the UI-only fixture. All 37 lineup cards spawned in both factions and in both viewports; exactly 18 used their approved High rigs with team masks and the other 19 stayed stock. This verifies loading and battle-scale presentation, not a re-test of every animated clip or frame rate.
- Playwright Linux WebKit at the same 390×845 iPhone dimensions independently confirms no remaining name-band overflow, the cream Settings title, and zero Daily Deal title/info intersections. No physical-device result is claimed.
