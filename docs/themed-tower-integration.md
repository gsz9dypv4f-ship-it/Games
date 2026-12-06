# Themed towers: runtime handoff

The renderer loads the approved [tower art](../apps/chaos-clash/art-astra/towers/) for Sunny Park, Neon Rooftop, Junkyard, Alien World, and Lab. Repacked runtime files are in [public/themed-towers](../apps/chaos-clash/public/themed-towers/manifest.json), with the approved PR #90 revision and original SHA-256 hashes in the manifest.

- Low and Medium use the low meshes and 512² team atlases. High uses the high meshes and 1024² atlases. The repo caps remain 7,000/18,000 triangles for kings and 6,000/16,000 for princess towers (low/high).
- Geometry uses meshopt. The same KTX2 atlas is shared across the damage states, plus across tower roles where they share UVs. Team paint comes from the approved color proofs, with fixed lights left unchanged. Towers share Sunny's KTX2 decoder workers. Only the active arena and its selected tier load during a match.
- The intact state loads first, followed by chipped, major and rubble. If a stage, texture or decode is missing, the existing tower remains visible. Stages share the intact origin and size reference; a broken model is never rescaled to full height. When the match ends its tower GPU resources are released.
- Uses the existing simulation HP and damage thresholds (below 67% and 34%), tower anchor, radius, team orientation, recoil opportunity, collapse time and existing rubble timing. The stock path, health UI, flags, damage rules, and match/online logic are unchanged.

To reproduce the packed files, run the following from the worktree with its existing dependencies installed:

```sh
node scripts/build-themed-towers.mjs /path/to/approved-90-checkout
```

The script requires exact approved commit `a876fa5e3d11bf7e889364a4cc1631a16d2158f9`, only reads its tower art and writes the runtime pack. No network asset lookup happens in the packer.

[See all five approved-to-runtime proof sheets](art-integration/themed-towers/).
