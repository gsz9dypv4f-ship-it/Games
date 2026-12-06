# Section 02: Towers and rewards

![Themed tower and reward art summary](section-summary.jpg)

## The five arena tower sets

King and princess tower art for all five arenas. Each tower has an intact model, initial damage, major damage, and destroyed rubble. All stages share their own tower’s game placement and do not change the collision or targeting footprint. Each variant has a low and high mobile tier.

### [Sunny Park](../../towers/sunny-park/)

- [Sunny Tower Before After](../../towers/sunny-park/sunny-tower-before-after.jpg)
- [Sunny Tower Four States](../../towers/sunny-park/sunny-tower-four-states.jpg)
- [Sunny Towers In Arena](../../towers/sunny-park/sunny-towers-in-arena.jpg)

### [Neon Rooftop](../../towers/neon-rooftop/)

- [Neon King Battle Before After](../../towers/neon-rooftop/neon-king-battle-before-after.jpg)
- [Neon King Studio Before After](../../towers/neon-rooftop/neon-king-studio-before-after.jpg)
- [Neon King Team And Four States](../../towers/neon-rooftop/neon-king-team-and-four-states.jpg)
- [Neon Princess Battle Before After](../../towers/neon-rooftop/neon-princess-battle-before-after.jpg)
- [Neon Princess Studio Before After](../../towers/neon-rooftop/neon-princess-studio-before-after.jpg)
- [Neon Princess Team And Four States](../../towers/neon-rooftop/neon-princess-team-and-four-states.jpg)

### [Junkyard](../../towers/junkyard/)

- [Junkyard Towers Battle Before After](../../towers/junkyard/junkyard-towers-battle-before-after.jpg)
- [Junkyard Towers Four States](../../towers/junkyard/junkyard-towers-four-states.jpg)
- [Junkyard Towers Full Battle](../../towers/junkyard/junkyard-towers-full-battle.jpg)

### [Alien World](../../towers/alien-world/)

- [Arena Board Before After](../../towers/alien-world/arena-board-before-after.jpg)
- [Battle Camera Before After](../../towers/alien-world/battle-camera-before-after.jpg)
- [Four State Before After](../../towers/alien-world/four-state-before-after.jpg)
- [Native Alien Phone Before After](../../towers/alien-world/native-alien-phone-before-after.jpg)

### [Lab](../../towers/lab/)

- [Lab Towers Arena Before After](../../towers/lab/lab-towers-arena-before-after.jpg)
- [Lab Towers Battle Before After](../../towers/lab/lab-towers-battle-before-after.jpg)
- [Lab Towers Damage States](../../towers/lab/lab-towers-damage-states.jpg)
- [Lab Towers Team Proofs](../../towers/lab/lab-towers-team-proofs.jpg)

## Chests and rewards

- [Five chest styles and closed/open states](../../props/chests/chest-rarity-and-poses.jpg).
- [Gold chest, current vs new in the screen design](../../props/chests/gold-chest-screen-before-after.jpg).
- [Coin, gem, crown, trophy and elixir: before/after and phone-scale icons](../../props/rewards/reward-props-before-after.jpg).

## Art handoff

- Keep damage variants on their intact model’s ground pivot and scale. Use the current game’s staged health art triggers; these assets do not change hit points, ranges, or timing.
- King’s native visible height is about 6.005 units; princess is about 3.996 units. The individual palette and pack notes explain each asset’s normalization. Do not resize rubble to the intact height.
- Pick the intended tier and apply the provided large team paint mask. Fixed glass/emission, baked shade and neutral body stay unchanged.
- Each chest has a fitted lid, closed idle, and an opening clip. Use the transparent icon in UI without baking in numerals. Token and chest Blender sources are packed.

[Per-file budget and atlas manifest](asset-validation.json). Art only; no runtime code, merge, balance or deployment.
