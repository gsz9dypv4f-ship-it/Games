# Phoenix · Sunforge firebird

An original Phoenix sculpt for Chaos Clash, not a Tripo reskin. There is no Phoenix source GLB in the visual baseline; the comparison uses the live game's existing code-built Phoenix mesh extracted for studio review. The hooked beak, high three-tip flame crest, folded talons, separate overlapping primaries and fork of five trailing feathers keep the silhouette recognisable under the battle camera. Amber tips and deep red inner feathers make it feel lit from within without covering the model with particles.

- [Studio comparison](phoenix-before-after.jpg) · [Turnaround](phoenix-turnaround.jpg) · [Blue / red proof](phoenix-team-proofs.jpg) · [Rebirth egg](phoenix-rebirth-egg.png)
- [Packed Blender source](phoenix.blend) · [High GLB](phoenix.high.glb) · [Low GLB](phoenix.low.glb) · [Separate egg GLB](phoenix-rebirth-egg.glb)

| Asset | Triangle count | Texture | Notes |
|---|---:|---:|---|
| Phoenix high | 15,022 | 1024 × 1024 | One skin; 3 slots reuse one atlas. |
| Phoenix low | 5,910 | 512 × 512 | Same rig/animation names; reduced small inlays and ring counts. |
| Rebirth egg | 2,544 | 1024 × 1024 | Separate static asset; cracked gold enamel and the warm emissive layer share the atlas. |

Both flying LODs fit the 16,000/6,000 Mythic budgets in the game's style bible. GLBs use +Z forward, a floor-aligned pivot and one unit of vertical bounding extent in their rest pose; Blender authoring is −Y forward, Z up. Attach to the existing Phoenix runtime hover, scale and durations if implemented; neither export alters that gameplay. The egg is an alternate art asset, not a promise to wire rebirth. Avoid applying the flyer hover to the egg.

## Surface and team treatment

The feather shapes are lofted and UV-painted with broad central quills and softer side vanes. Rough warm enamel controls the body, with glossier golden keratin on the bill and nails. Inner fire uses small inherited amber/cream inlays and warm glow on a dedicated material. The emissive pieces are not team-colored. The chest talisman and two wing root harness blanks are the only team islands: steel neutral for runtime tint, deep blue for allies, coral/deep garnet for rivals. Mask and proof atlases have identical untouched pixels outside those islands. Tint the panels, not the feathers, eyes, or fire. Retain the live team ring as another readability cue.

The neutral GLBs each embed one atlas image. The high/low shade images keep palette in RGB and painted shade in alpha; the flat neutral albedo, explicit binary team mask and two display-only team proofs are included outside the files as editable art. Keep the material opaque; the alpha channel is a shade signal, not transparency. Bloom is optional and can be dropped at Low. No lighting comes from the battle asset files themselves.

## Flight and rebirth

The shared 16-bone rig has neck/head, split tail and talons, and three feather groups per wing. The six verified clips in both exports are 30 fps. In Blender, unmute one NLA track at a time; low LOD and the separate egg are hidden in the default studio view.

| Clip | Read |
|---|---|
| idle | Hover loop with quiet chest and tail follow-through. |
| walk | Compatibility name for the fly travel loop: held upstroke into a broad, sharp downstroke; translation remains game-owned. |
| attack | Gather back, strike and hold the beat, then settle; the existing game decides when the projectile is emitted. |
| hit | Recoil, wing flare and short recovery. |
| death | Lopsided fold and descent; the game owns the handoff to its egg logic. |
| deploy | Tight wing fold opens in two beats before hover. |

Art delivery only. No game code, stats, assets outside this folder, or deployment settings were changed.
