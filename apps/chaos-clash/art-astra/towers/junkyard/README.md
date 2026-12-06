# Junkyard / King Citadel and Princess Sentry

Theme treatment for the existing tower models, not new gameplay. The [approved Junkyard look target](../../look-targets/03-junkyard-portrait.png) and original [main](../../../assets-src/models/main-tower.glb) / [side](../../../assets-src/models/side-tower.glb) Tripo meshes set the silhouette, scale and pivots. The taller King keeps the crown, struts and off-axis dish; the lower Princess keeps her broad shoulder, compact aim head and fixed amber/red eye.

## What changed

- Pale cream salvaged steel and scuffed corrugations give the towers separation from the ochre floor. Warm copper vents, honey-gold fasteners and King crest keep the metal from looking monochrome.
- Broad blue/red enamel across the King’s shoulder belt, legs and high collar, and across the Princess’s collar, roof and shoulders. Main structural cream, fixed turquoise power accents and amber Princess eye are never recolored.
- Intact, chipped, major damage, and rubble are separate meshes. The chipped state removes local shell geometry and exposes a recessed intake; major damage breaks the top and shell, exposing bent metal and loose pieces; rubble remains near the original pad with broken roof enamel, scrap, cable and a low stump. No collapse debris extends beyond the original role footprint.

## Preview

- [Matched local native battle-camera closeups](junkyard-towers-battle-before-after.jpg): current blue and red Tripo towers and the art pass in the same local Junkyard renderer, using the actual 22° game camera and fixed optical crops.
- [Full six-tower battle-camera view](junkyard-towers-full-battle.jpg): unchanged game framing and placements. No code or live asset replacement.
- [Four damage silhouettes](junkyard-towers-four-states.jpg): matched high-angle studio views at constant role scale and pivot. These are artwork states, not new HP thresholds.

## Export and integration notes

Both intact tower meshes match the native height, footprint and 0,0,0 ground origin. GLB convention is +Z forward and intact one unit high. Scale all four states by the same runtime transform: the capture applies 6.0047 game units of height for King and 3.9956 for Princess. Matched stock footprints are approximately 6.3675 × 4.3978 and 3.5283 × 2.1421 game units, respectively. Leave existing collision radius, turning, targeting, damage thresholds, bar and effect anchors unchanged; this art pack does not wire them up.

- Files use role, state, and LOD: e.g. junkyard-king-major-low.glb. King limits are 18,000 / 7,000 triangles; Princess limits 16,000 / 6,000. All variants use a common UV layout per role.
- Every GLB has one opaque material/draw range and one compressed WebP: 1,024² high, 512² low. RGB is neutral sRGB paint; alpha is linear soft sky/occlusion shade, not opacity. Highlights, painted exposed steel and scuff details are baked into the textures instead of runtime effects. Arena-specific lighting and performance remain integration work.
- The standalone team mask only marks enamel. Blue/red proof PNGs are visual checks, not extra runtime textures. Blender files pack editable cleaned Tripo masters, eight state/LOD meshes each, neutral/shade/team images and studio treatments. Set the active atlas on the shared material to inspect either team.
