# Kite Courier
**Common troop · 2 elixir · fast flying support / pocket escort**

The Sunny Park post route is a smiling turquoise manta glider with an oversized parcel, laminated wings and a small arrow tail. The silhouette reads as a single sweeping boomerang, not a rotor drone or a swarm. Broad neutral wings and tail paint take the team blue/red; the turquoise chassis, cream face, opal eyes and warm parcel never change.

## Proposed level-one kit
| HP | Hit | Interval | Move speed | Attack range | Sight | Radius | Targets |
|---:|---:|---:|---:|---:|---:|---:|---|
| 265 | 45 | 1.20 s | 1.55 | 3.4 | 5.8 | 0.44 | Air and ground |

**Priority Post:** On deployment, grant the nearest friendly non-building troop within 2.8 field units a visible parcel-pennant and +18% move speed for 2.4 s. One recipient; no stacking, attack-speed boost, tower effect or repeat delivery. Equal distance resolves by stable unit ID; no ally in range means no grant. Courier fires one enamel-green air pellet per attack. Read as a quick support investment, not a solo duelist.

- **Favours:** Can temporarily accelerate a Street Brawler shield push or help a friendly Scrap Bot close against a distracted ranged troop. An opposing Scrap Bot cannot target the Courier; it can still attack its escorted ground ally. Useful over a Boom Box wave that only affects ground.
- **Countered by:** Laser Drone outranges it 4.5 to 3.4 and wins sustained single-target damage; Sky Harpoon’s 330 base damage can erase 265 HP in one clean base-level shot. Firefly Drones can overwhelm it if all four connect; the Courier is no substitute for their combined DPS.
- **Playtest:** Verify a sped-up ground unit still takes legal paths. Watch for unusually fast lane arrivals when paired with charge cards and whether eco decks get too much uncontested tower chip at 2 elixir.

## Asset handoff
- Editable `kite-courier.blend` includes both LODs, packed textures, studio cameras, both paint variants and a 7-bone rig. `kite-courier-high.glb` and `kite-courier-low.glb` have opaque body, team and glow primitives on a single skin. See `asset-data.json` for exported counts. 1024²/512² embedded atlas; shade is stored in alpha, not opacity.
- Rest bounds 1.0 tall; +Y up, +Z front in glTF. Stationary root; runtime sets hover height. Rigid weighted seams overlap on wing tabs and parcel harness to preserve the toy shells.
- 30 fps: idle 1–33; fly 1–17 (two power beats, seamless); attack 1–27 (**contact frame 10**, positive-Z nose); hit 1–17; death 1–31; deploy 1–24. Match animation playback rate to gameplay wind-up. Priority Post’s pennant only needs to attach once to the receiving ally; do not attach the sculpted parcel to game state.
- `portrait.png` is 480×600 with transparent matte. `framed-proof.png` uses the existing common frame. `paint-and-shape-review.jpg` shows neutral and both teams.
