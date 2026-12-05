# Battle HUD · bright V2

[Three-way review: current game, dark V1 and bright V2](battle-current-dark-bright.png) · [Full portrait](battle-sunny-park-bright.png)

This is a static skin proposal over the same 9:19.5 Sunny Park battle capture and art layout used in Dark V1. The four hand slots, Next, emotes, count and ten pips retain the lower tray; opponent and time retain the top corners, crowns flank the river on the right, and tower labels retain their live world anchors. No camera, units, terrain, inputs, rules, or code changed. The bright and dark concepts show the same example cards; the original game column shows the live hand from that capture.

## Palette and material

- **Bright blue shell:** #64B9FF face, #367BD8 lower shade, #B9EBFF bevel, #182D63 inky edge and dropped bottom seam. Ivory #FFF4D7 text uses a dark perimeter for legibility.
- **Gold accents:** #FFE16F face and #F5A631 sides distinguish tap controls from status labels. Sculpted rims and reflected highlight stripes carry gloss without a shader.
- **Elixir:** #F695FF → #B626DA for the drop; hot pink-purple pips on a navy rail. Keep the count and ten units explicit rather than relying on color.
- **Teams:** #3D8BFF ally and #FF4D5E opponent, plus placement and a distinct gold crown. The reds and blues stay attached to the live team semantics.
- **Portraits:** use Chaos Clash's own expressive character artwork, with a large head or signature feature. Blue, violet and amber treatments illustrate common, epic-tier upgrade and legendary states. The mint top notch means selected, not a rarity. The amber example's dimmed art and muted purple cost mark insufficient elixir. Actual card rarity and upgrades remain game-owned.
- **Type:** Fredoka Extra Bold / Bold, warm cream, strong navy stroke and restrained shadow. Use the shared UI font/license once and a rounded system fallback; SVG skins carry no baked labels or font dependency.

## Components

The SVGs in **bright-assets/** are static transparent skins (not code). The meter track and pip are separate. The timer only supplies decorative chrome; render time and status text live. Tower fill artwork is clipped inside its track by the real HP fraction. Use the supplied independent crown, settings, emote and drop art instead of compositing text into an image. Keep the V1 sizing/layout and safe-area rules in [README.md](README.md).

## Motion and input-state handoff (spec only)

| State | Direction | Reduced motion |
|---|---|---|
| Card tap | 70 ms ease down: card face drops 2 CSS px, lower shadow compresses. 140 ms bounce-back settles to rest. Accent remains present while card is selected. | Keep only a 1–2 px visual stroke/shadow change. |
| Card selected / keyboard focus | Display mint rim and pale top notch immediately. Optional single 160 ms brightness lift. Keep independent keyboard focus outline and native affordance. | Static high-contrast ring and notch. |
| Unaffordable card | Dim the portrait and mute the drop together, but leave rarity outline, name and number legible. A denied action may flash the cost once; no shake over the battle area. | Static state; one outline change on denial if enabled. |
| Card empty → new | Show the recessed empty frame. After existing refill timing, bring the portrait in over 150 ms from 5 CSS px below with a small opacity ease. | Instant swap with visible outline. |
| Elixir ticks / fills | Add the next pink-purple pip and swap the count at the actual resource increase. One 150 ms outward gloss pulse per pip; never across the battlefield. At cap, hold a short, bright rim around the drop rather than looping. | Count and pip update without a pulse. |
| Crowns and timer | If score changes, crown may nudge up 2 CSS px then settle (160 ms). Time changes only by digits; low time may swap to coral with visible label. No flashing. | Immediate number or label change. |
| Tower damage | Clip the fill over about 140 ms, keeping the label and level stable; the 12.3 px reference HP numerals have a fuller navy edge on the 432 px design grid; heal/damage values remain the exact live values, never tween the text. | Instant clip. |

Keep the game's touch targets, short keyboard focus path, readable labels, reduced-motion preference, current tray fraction and existing HUD anchoring. This folder is only an art reference; none of these motions or skins has been wired into the game.
