# Match states · Bright Toy Enamel

| Screen | Current versus target | Full-size art target |
|---|---|---|
| Loading | [Before / after](loading-before-after.png) | [Loading portrait](loading-bright.png) |
| End of battle | [Before / after](results-before-after.png) | [Victory](results-victory-bright.png) · [Defeat](results-defeat-bright.png) · [Draw](results-draw-bright.png) |

Each proposed full portrait is 864 × 1872 (9:19.5). The current before images were captured from the unmodified local game at 396 × 858. The end-of-battle comparison preserves the actual test result: Milo vs Neon Biscuit, 3–0, +30 trophies, +12 XP, a Wooden Chest, the two quest progress updates, and 0:01 from the accelerated QA fixture. Its target backdrop is a separate rendering of the same native fixture/camera after the red towers collapse, with only the result overlay hidden in the capture. Defeat and draw are illustrative additional states, not actual recordings. The loading baseline was captured at 0%; the proposed image shows the existing later 80% "Downloading the arena..." step to make both the empty track and gold fill treatment clear.

## Loading

A sky-blue radial field frames the original Chaos Clash characters. The hero trio uses the repository's own Scrap Bot, Street Brawler and Alien Swarm concept art, separated from their turnaround backgrounds. Chunky bespoke lettering and a small river-and-bridge illustration introduce the battle without borrowing another game's logo or assets. Rounded #182D63 keylines and deep blue bevels give the top logo, progress track, stage and tip a tactile frame. The gold bar is deliberately visually distinct from battle's pink-purple elixir.

The full backdrop with the characters is available without titles or UI in **assets/boot-background.png**. For startup, use a tiny blue or CSS fallback first and load the optional artwork without blocking real boot content; don't wait on the larger portrait/static reference or fetch a font before showing startup progress. Character cutouts are also available separately for a responsive layout or tighter cache budget. Keep progress tied to the actual boot step and integer percent; retain the existing status and tip text as live, localizable content rather than flattening it into imagery. Crop only nonessential rays/characters on unusually short viewports; preserve the progress row and tip above the bottom safe area.

## End of battle

The oversized crown medal tells the outcome first, with named opposing crown cards at equal visual weight. A toned navy scrim keeps the actual battle arena visible around the frame without competing with the rewards. Color changes by state, but the result, reason, team names and numerical score all appear as text. A warm gold primary button and mint acknowledgement button use the same toy-enamel palette as home and battle. Retain both original click targets, rewards and optional sections, with scrolling/safe-area behavior when strings or stats wrap. In online results use the actual Rematch/Leave, verification, waiting or void state; this study does not add a reward or action to those flows.

The **assets/** folder contains static self-contained vector skins: large result panel, status and reward frames, crowns, shields, medals, reward symbols, tip, progress shell/fill and button states. They are not UI code. Prefer sliceable border corners and live HTML for titles, numbers, stage reason, tooltips and buttons. Use the shared Fredoka UI type with a rounded fallback; no additional embedded fonts. Keep chest slot capacity, unlocks, quest rows and XP messages conditional according to the current game data.

## Motion and reduced motion (art direction only)

| Moment | Normal | Reduced motion |
|---|---|---|
| Boot progress | Ease the clipped fill to the next *actual* step in 160 ms; percent updates immediately. Status/tip rotation can crossfade once when the text changes. | Immediate width and text update. |
| Ready / transition | A single 150 ms soft gold highlight when the existing Ready state arrives; then the current menu handoff. No idle loop or artificial delay. | Direct handoff. |
| Result enter | Set all text and actions immediately. Frame enters with short 140 ms fade; medal settles over 210 ms. Victory may play one small four-spark accent. Defeat and draw stay restrained. | Present frame, medal and text together. |
| Crowns / rewards | Earned crowns can settle one at a time within 220 ms total; reward values are real values and available from the start. | Show all values and crowns immediately. |
| Buttons | Compress lower shadow and drop face by 2 CSS px on press. Keep keyboard focus visible and disable only when the current flow says so. | Static focus or pressed edge; no movement. |

These are static art targets and production artwork suggestions. No game code, 3D, flow behavior, or deployment files changed.
