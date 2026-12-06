# Reset Ribbon
**Rare • 2 elixir • Friendly troop cleanse spell**

A reactive cleanse with no damage, healing, or permanent protection. Healing Rain restores health over five seconds and also helps buildings. Reset Ribbon trades that sustain for one brief opportunity to recover a stalled push.

| Proposed level-one tuning | Value |
|---|---|
| Radius | 2.6 tiles centered on cast point |
| Anticipation | 0.25 s shimmer |
| Eligible targets | Up to 3 allied troops, air or ground; no towers or buildings |
| Selection | On resolve, pick eligible affected troops nearest to cast point, stable tie-break; unaffected troops don't use a slot |
| Effect | Clear one active freeze, stun or temporary slow per target, priority in that order if multiple apply |
| Never does | Heal, damage, grant immunity, or suppress zones; a persistent source can reapply immediately |

**Counterplay.** Good answer to a Freeze Pulse on two or three friendly troops, but does not undo the 90 damage or unfreeze affected structures. Use it on troops at the edge of a slowing zone when they're able to leave; Tar Pit and other persistent control can reapply. Plasma Bomb is direct damage and gives Reset Ribbon nothing to undo. Split enemy units into disconnected engagements or layer a new control effect after the wash.

## Art and handoff
- [Full-bleed 480 × 600 painted card art](portrait.png), [Rare-framed proof](framed-proof.png), [art and timing sheet with 72 px proof](effects-review.jpg). The frame proof is reference, not a replacement for the UI frame.
- [Ground cue](fx-ground.png) is a broken pearl-tipped ring; [air accent](fx-air.png) is a pair of interlacing pearl-mint bands. Let the bands rise and disperse at resolve; never add floating plus signs, healing droplets, or replacement health flashes. Keep any future per-target confirmation small and only show it on successful cleanses.
- [Editable layered SVGs](portrait.svg) for the portrait and both effect sheets ([ground](fx-ground.svg), [air](fx-air.svg)). No font or external asset dependencies.
- Two independent straight-RGBA 4 × 4 sheets, 256 × 256 px per frame, 1024 × 1024 px each. Zero-based row-major frames at 24 fps; 0–5 cue, resolve at frame 6 (0.25 s), strongest frame 7, decay 11–15. Frame 15 clears completely. [Machine-readable timing and scale](effects.json).
- Use a stationary, flat 5.2-tile ground quad and a ~3.5-tile billboard centered above the cast. No facing input. Allow two layers per cast and avoid full-screen bloom on Medium.
