# Aurora Regent
**Mythic • 6 elixir • troop • ground ranged support / formation switch**

A bright toy-enamel polar conductor, not another armoured giant: huge two-point split cape, chamfered mint tuning-fork sceptre, pearl collar and bright contrasting visor. Blue or red is carried by cape faces, megapauldrons and greaves. The ivory, gold, skin and mint effects never tint. At battle size, look for the twin cape ends and the large fork as one silhouette. The idle aura is subtle; Prism Relay gets the bright two-ended effect.

## Level 1 design
| HP | Damage | Attack interval | Move speed | Range | Sight | Radius | Targets |
|---:|---:|---:|---:|---:|---:|---:|---|
| 1,620 | 152 | 1.55 s (~98 DPS) | 0.98 | 4.8 | 6.5 | 0.86 | Ground and air |

**Prism Relay • 2 elixir • 14 s cooldown.** Select an allied ground troop within 5.5 tiles in the same lane and on the same side of the river. Mint and rose endpoint markers charge for 0.55 seconds, then both units exchange places. Both destinations must still be legal, unoccupied by third parties and clear of terrain. No movement of towers, buildings, opponents or fliers; no heal, invulnerability, cooldown resets, crossing the river or hazard escape immunity. Do not cancel active debuffs on either body. A stun or invalid target during wind-up cancels both halves. Initial playtest: start cooldown and consume elixir only on successful exchange; separately test a short cancellation lockout to avoid repeated fake-outs. Design values are a starting point, not implemented balance.

**Why this slot:** Void Colossus changes enemy positions by pulling enemies into a damaging field; Raven Queen pressures from the air and steals elixir. Regent protects positioning using a visible ally-only exchange, giving a ground deck a proactive, non-damaging Mythic ability. Lower brawling HP than Cyber Yeti and under 100 DPS so the 6+2 elixir line needs a partner.

**Matchups:** Swap a weakened Regent with Street Brawler or Cyber Yeti to take safe advantage of tank HP. A correctly timed exchange can also keep a ranged ally from taking Pogo Bot's first hit. Freeze Pulse before frame 17 cancels the cast; a queued Meteor Strike on either marked destination, or a Gravity Well covering both close endpoints, can punish the timing. Split-lane pressure with quick units such as Skate Goblins punishes this expensive, same-lane duo. Kitecatcher is not an intrinsic counter: Regent is grounded. Matchups are playtest hypotheses.

## Integration handoff
- Both GLBs: one skinned mesh with three material primitives, including `team_tint  •  cape and megapauldrons` and fixed `Aurora emission`. 11,910 triangles high, 5,618 triangles low. 19 exported joints with one skin. One 1024² / 512² RGBA colour atlas per LOD respectively, with directional hand-painted shade in alpha. Its alpha is data, not transparency. The Blender source has packed textures and arbitrary external references are not needed. `aurora-regent-atlas-{high,low}.png` are reusable sources.
- Rest y = 0 through 1, front +Z; no y-up root motion. Jointed mantle and two cloak panels are part of the main skin; attach designer aura as a separate camera-safe sprite. Six standard clips plus ability at 30 fps. Clips: idle (2 s loop), walk (26f loop; distance ≈0.28 of body height per two steps), attack (contact f13), hit (0.53 s), death (~1.63 s), deploy (~1.07 s), ability (swap f17; index 8 in the effect sheet).
- `aurora-regent-portrait.png` is the transparent studio export. `mythic-framed-proof.png` uses the existing Mythic frame; the separate art is what goes in the game. `render-review.jpg` shows base and both teams.
- [Prism Relay and idle aura](prism-relay-review.jpg) • `prism-relay-atlas.png` has 16 cells of 192×192 at 15 fps. At zero-index frame eight, play the brightest simultaneous flash at both endpoints, then fade. Markers carry team ownership without tinting the mint/rose ability. No code, traits or mechanics are changed.
