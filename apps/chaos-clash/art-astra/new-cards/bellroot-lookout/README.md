# Bellroot Lookout

**Epic · 3 elixir · Building · Reveal support with light anti-air**

A rooted sentry rings its warm chime on each scan. Its distinct upward bell and mint leaf canopy mark a stationary detector, not one of the lane towers. Grows useful when allied troops cover it; not a replacement for raw anti-air damage.

| Level-one starting point | Value |
|---|---:|
| HP | 960 |
| Air damage / attack interval | 68 / 1.6 s |
| Targeting, attack range, sight | Air only · 5.0 · 5.6 |
| Speed, placement radius, lifetime | 0 · 0.62 · 30 s |

**Signature, Clear Chime:** After the six-second initial wind-up and every 6 seconds during its lifetime, emit a 4.3-radius detection pulse. Cloaked enemies inside can be seen and targeted for up to 1.2 seconds while inside the field; leaving restores normal cloak immediately if it remains active. A pulse does not damage, extend or clear cloak, reveal future entrants, or interrupt attacks. Natural cloak expiration still takes priority. Air attacks are normal independent bell shots.

**Matchups:** Time and position Clear Chime so allied ground attackers can see **Ninja Frog** during his opening stealth, or let a teammate target **Lantern Ghost** during its kill-cloak. Neither matchup is an automatic win: a 6 s interval leaves a large timing gap. **Pogo Bot** attacks without receiving bell damage, **Hacker** can temporarily disable it, and **Storm Wyrm** is too durable for its light shots alone. Choose **Sky Harpoon** instead when stopping big flyers matters more than exposing flanks.

**Art direction:** A tall sienna trunk carries a large forward/upward mint and brass bell, clear dark dish and luminous clapper. Root flare keeps it grounded. Neutral collar and trunk plates accept red/blue; the leaf canopy and warm chime stay the same color for both teams. The occasional stealth scan should be a wide, short mint-white expanding outline on the ground so it doesn't read as a damaging attack.

- [Neutral / red / blue and 72 px study](turnaround-and-team-paint.jpg) · [Motion keyframes](motion-keys.jpg)
- [480 × 600 transparent hero](portrait.png) · [Framed Epic portrait](portrait-framed.png)
- **DCC:** `bellroot-lookout.blend` with one rig, packed textures, both LODs, six editable actions, soft key/fill/rim and orthographic proof camera.
- **Runtime:** high 5,084 triangles (1,024 atlas), low 2,656 triangles (512 atlas); one mesh and one skin per GLB, 7 bones, one weight per vertex, unchanging root at origin. +Y up, +Z front, bottom at 0, exactly 1.0 tall. Atlas alpha stores baked shade, not opacity. Tint only `team_tint | neutral removable paint`.
- **Clips:** 30 fps. `idle` 60f, `walk` 36f (rooted mechanical rehearsal cycle, no stride), `attack` 27f (**bell contact frame 11**, 0.367 s), `hit` 13f, `death` 43f, `deploy` 25f. The scan can reuse the short chime pose independently of the attack clock.

Design and art only. Figures and counter timings are first-playtest hypotheses, not live balance changes.
