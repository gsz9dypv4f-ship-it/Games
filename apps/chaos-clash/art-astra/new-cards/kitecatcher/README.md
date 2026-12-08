# Kitecatcher
**Rare troop · 3 elixir · mobile single-target anti-air**

A short upright park ranger in a pilot helmet, sporting amber lenses and an oversized, open, gold catch hoop with a shaped cord cradle. The toy reads as a net silhouette before you see the hands. Jacket, boot cuffs, helmet shell and two hoop plates tint blue/red; amber rim, sand skin, opal eyes and chalk cords stay fixed. The hoops are opaque bounded geometry, not an alpha billboard.

## Proposed level-one kit
| HP | Air / ground hit | Interval | Move speed | Attack range | Sight | Radius |
|---:|---:|---:|---:|---:|---:|---:|
| 515 | 107 / 52 | 1.30 s | 1.10 | 5.1 | 6.2 | 0.43 |

**Catch Line:** Prioritize an eligible visible flyer when acquiring a new target. Hits airborne troops for 107 and ground troops for 52. Keeps the same shot interval when grounded targets are all that’s left; does not pull, stun, reveal, retarget an in-progress shot, or force enemies to land. Net pose points up; an enamel pellet shape is sufficient for an implementation prototype. Damage to towers counts as ground if targeted under existing rules.

- **Favours:** 5.1 attack range gives a 2.5-unit first-contact lead against Jetpack Chimp’s 2.6 lob and pressures Lantern Ghost when visible; can protect Rocket Kid from a few flyers without anchoring a building.
- **Countered by:** Scrap Bot and Sewer Rats exploit the low ground damage; Lantern Ghost can still break target lock with its normal stealth under existing targeting. Sky Harpoon remains the stronger specialist: much longer reach, 330 air damage and a reel, all traded away for movement here.
- **Playtest:** Tune the opening shot priority rather than adding a slow or pull. Watch same-level Firefly Drones: a shot defeats one flyer, but the other three remain active.

## Asset handoff
- Editable `kitecatcher.blend` includes both LODs, packed textures, studio cameras, both paint variants and a 10-bone rig. `kitecatcher-high.glb` and `kitecatcher-low.glb` have opaque body, team and glow primitives on one skin. See `asset-data.json` for exported counts. 1024²/512² embedded atlas; shade in alpha is not opacity.
- Rest bounds 1.0 tall; +Y up, +Z front in glTF. Stationary root. Nominal walk stride 0.36 × height per complete two-step cycle; tune playback against actual collision-circle scale. Use the **launcher** bone to locate the hoop strike, not a separate model.
- 30 fps: idle 1–61; walk 1–25 (two steps); attack 1–26 (**contact frame 9**); hit 1–15; death 1–31; deploy 1–23. Normal walk shows alternating boots while the hoop counterbalances.
- `portrait.png` is 480×600 with transparent matte. `framed-proof.png` uses the existing rare frame. `paint-and-shape-review.jpg` shows neutral and both teams.
