# Hacker · art handoff

The original Tripo geometry, UV layout, and silhouette are retained. Retouches target team readability rather than a replacement: broad team enamel on the brow and hood, readable gauntlet highlights and boot bands, warmer copper cable edges and a separate bright cyan visor and projected keyboard.

- 37,290 source triangles; 9,998 high and 3,998 low after seam cleanup and LOD.
- GLBs: height 1, +Y up and +Z forward, feet at zero; 19 deform joints (20 bones in Blender), 1024²/512² neutral WebP albedo with shade in alpha, separate team mask.
- Keep hair, skin, lit cyan and copper cables out of team tint. The holographic keyboard is biased to chest weights to stay coherent through the cast rather than smearing between arms.
- Six 30 fps clips: idle, walk, attack, hit, death, deploy. Caster animation winds in, makes contact at Blender frame 9, then eases out. Walk authored for ~0.195 stride; tune playback to game movement rather than translating the whole clip.
- [Studio comparison](hacker-original-vs-repaint.jpg), [team/motion proof](hacker-team-and-motion.jpg), [Sunny Park before/after](hacker-battle-before-after.jpg). Packed editable Blender source included.
