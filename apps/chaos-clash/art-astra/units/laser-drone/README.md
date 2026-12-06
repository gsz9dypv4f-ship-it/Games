# Laser Drone

Production pass on Chaos Clash’s own existing Tripo mesh. The recognizable spherical dark hull, four vertically paired fans and underslung lens are retained. No original silhouette components were rebuilt or replaced. The upper casing, cheek armour, rear shoulder panels and rotor rims carry team enamel. Original alloy shading has been lifted toward cool steel; the fixed cyan aperture, face slits and fan lights retain contrast against the graphite shell.

- **Review:** `laser-drone-turnaround.jpg` shows the unchanged original and revised high LOD under the same front, battle-angle and rear cameras, with blue and red applied as examples.
- **Source:** `laser-drone.blend` packs the texture maps, original reference mesh (hidden), editable high/low LODs, six-joint skin, NLA actions, cameras and lights. Only the high mesh is shown by default.
- **Runtime:** `laser-drone-high.glb` **7,978 triangles** / `laser-drone-low.glb` **2,970 triangles**. These use the original UV layout and the same source-facing convention, height 1 and glTF +Z forward. Retained silhouette comes from the original 38,838-triangle model with UV-preserving decimation.
- **Skin:** Root + floating hull + four radial fan pivots. Inside the fan housings, blended weights let the interior spin without moving the outer frame and struts. Adjacent rotors counter-rotate. The game should still control hover height and position.
- **Motion:** `idle` (hover), `walk` (in-place powered flight, not footsteps), `attack` (charge and recoil), `hit` (airborne kick), `death` (loss of lift) and `deploy` (short airborne descent and recovery, with no ground contact). Each clip is authored at 30 fps.
- **Texture budget:** One RGBA texture per GLB, 1024² high and 512² low. The RGB shares the painted UVs; alpha is optional soft directional shading derived from the source bake and normals. The separate grayscale `laser-drone-team-mask.png` uses the same UVs. Optics and graphite remain outside the team mask, and no extra roughness/metallic texture is needed.

## Preview team paint

Replace the neutral texture on the three shared-atlas material slots with `laser-drone-team-blue-proof.png` or `laser-drone-team-red-proof.png` (sRGB, no texture-Y flip in Three.js, white material tint). The atlases are identical outside the actual team mask, including the lens. For runtime tinting, use the UV mask on the neutral atlas; `team_tint` labels the main colourable triangles as a fallback, but the mask includes fine colour feathering at material boundaries. In Blender, these proof atlases are packed and can be selected in each material’s image node.

[Large close-up at the battle camera](laser-drone-battle-closeup-before-after.jpg).
