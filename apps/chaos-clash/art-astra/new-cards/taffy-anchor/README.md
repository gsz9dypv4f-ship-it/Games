# Taffy Anchor

**Rare · 3 elixir · Building · Ground charge interception**

A candy-shop capstan plants its toy skids, then flicks a bright ribbon into the path of a ground attacker. It buys positioning time instead of dealing turret-level damage. Intended for placement across the approach to a defended lane, not as a general ranged damage source.

| Level-one starting point | Value |
|---|---:|
| HP | 1,250 |
| Damage / attack interval | 45 / 1.65 s |
| Targeting, attack range, sight | Ground only · 4.3 · 5.3 |
| Speed, placement radius, lifetime | 0 · 0.72 · 32 s |

**Signature, Sticky Catch:** Its first successful hit on each enemy cancels that enemy's current charge if active, clears its run-up, and slows movement by 25% for 1.1 seconds. One catch per target ID per building; normal damage only after that. No stun, drag, leash, or anti-air. A charge can rebuild after the slow wears off. Suggested gameplay proof: attacks at first contact when ready so the building's counter depends on where it was placed, not an instant cast lockout.

**Matchups:** A forward placement can catch **Raptor Rider** before its doubled building hit, and a well-timed shot prevents **Thunder Rhino** from delivering the charge's double damage and stun on that pass. **Laser Drone** and other flyers can attack without receiving return fire. **Plasma Bomb** does not kill a full-health Anchor by itself; it punishes bunching and makes it easy for another attacker to finish. It trades single-target reliability for damage versus **Turret** and broad area control versus **Tar Pit**.

**Art direction:** Low and wide with an unmistakable candy-pink horizontal capstan and single pale snapping bar. Cream bearing caps, magenta underside and apricot trim remain fixed; only the broad fascia and inset pads tint. The rose ribbon and pale amber light never inherit team color. The controller can play one short pink streak at each hit; a larger candy pull and immediate release belongs only to the first catch.

- [Neutral / red / blue and 72 px study](turnaround-and-team-paint.jpg) · [Motion keyframes](motion-keys.jpg)
- [480 × 600 transparent hero](portrait.png) · [Framed Rare portrait](portrait-framed.png)
- **DCC:** `taffy-anchor.blend` with one rig, packed textures, both LODs, six editable actions, soft key/fill/rim and orthographic proof camera.
- **Runtime:** high 4,034 triangles (1,024 atlas), low 2,106 triangles (512 atlas); one mesh and skin per GLB, 6 bones, one weight per vertex, unchanging root at origin. +Y up, +Z front, bottom at 0, exactly 1.0 tall. Atlas alpha stores baked shade, not opacity. Tint only `team_tint | neutral removable paint`.
- **Clips:** 30 fps. `idle` 60f, `walk` 36f (anchored rehearsal cycle, no stride), `attack` 27f (**snap contact frame 9**, 0.30 s), `hit` 13f, `death` 43f, `deploy` 25f. Poses wind up, snap and overshoot without moving the root.

Design and art only. Figures and the weaker-than-turret trade are first-playtest hypotheses, not live balance changes.
