# Titan art prototype (not approved or deployed)

This test branch preserves an independently authored Titan candidate. It uses
an adapted **Blender Studio Human Base Meshes v1.4.1** Realistic Head Sculpt
(CC0) and new fitted armour, limb surfaces and gauntlet. It is not the
gated Real_CGI Thanos model or a mesh extracted from a viewer or game.

- Source: [Blender Studio’s official CC0 asset bundle](https://www.blender.org/download/demo-files/#assets).
- [Official bundle ZIP](https://mirror.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.4.1.zip), kept outside Git.
- The old game GLB supplies only the existing joint transforms, inverse bind
  matrices and animations. Its geometry and texture assets are removed before
  packing. Rig, input timings, gameplay, FX and reward rules are unchanged.

## Rebuild

Use Blender 4.3.2, Node 22+, and this repository's pinned npm dependencies.
All scratch output goes outside the repository:

1. Download and extract the official CC0 Blender ZIP above into a scratch
   directory. Save the original `titan.high.glb` and manifest from preview's
   #187 merge into that scratch directory (do not use the derivative as the
   original rig source), for example:

   ```
   git show ccd4a50:apps/chaos-clash/public/models/titan.high.glb > "$WORK/titan.high.glb"
   git show ccd4a50:apps/chaos-clash/public/models/manifest.json > "$WORK/manifest.json"
   ```

2. From the scratch directory, run Blender with the bundle's
   `human_base_meshes_bundle.blend` and `--python /path/to/sculpt.py`. It writes
   temporary high/low mesh JSON and a transparent studio review PNG.
3. From the repository, run
   `node scripts/dev/titan-art-prototype/pack-titan.mjs "$WORK"` and
   `node scripts/dev/titan-art-prototype/portrait.mjs "$WORK" "$PWD"`.
   The output contains both packed GLBs, the manifest entry and two portraits.
4. Compare standard and Snap poses on an actual rendered battle canvas before
   accepting this art. This branch is only a prototype. No game release is
   authorized by the presence of the files.

Focused QA targets: `titanArt.test.ts`, `modelCredits.test.ts`,
`models.manifest.test.ts` and `tests/e2e/titan.snap.spec.ts`.

## Visual review result (not a ship recommendation)

[Titan-prototype-review.jpg](./Titan-prototype-review.jpg) compares the exact
old and new GLBs rendered by a compatibility WebGL fixture. It uses the
production `View.resize` camera and battle model height; the figure renders
are not a full native battle scene. The app’s software render submitted the
frontier models but did not display any animated unit/tower pixels in the
available Chromium medium capture, including on stock, so no actual app
battle screenshot or physical Safari visual pass is claimed.

The alternative makes skin, team enamel and the oversized gauntlet clearer
at battle scale, but the collar/plates and some of the moving pieces still
look too constructed in close-up. Keep the live model; treat this branch as
a lightweight pipeline proof while sourcing a higher-detail authored model.

## Verification receipt

- 28/28 focused asset, manifest and attribution tests passed on the exact
  restored candidate.
- The native app Snap scenario passed in Chromium at 1366 × 768: the loaded
  rig played the ability and the simulated board erased both sides’ troops
  without erasing the caster or enemy building.
- Linux WebKit on an emulated 390 × 845 iPhone rendered both candidate
  team colours in the isolated compatibility fixture. The native app
  WebKit smoke timed out during initial Vite navigation before any deck
  or Titan action. There is no native Safari visual or physical-device pass.
- Both GLBs use one skinned primitive, 22 joints and nine original clips.
  The rig has independent thumb and middle-finger bones and the animated
  hand FX socket. High: 13,818 triangles, 317,368 bytes, 1024 PNG atlas.
  Low: 5,307 triangles, 223,968 bytes, 512 PNG atlas.
- No code rules, rewards, relay, replay version or production branch changed.
