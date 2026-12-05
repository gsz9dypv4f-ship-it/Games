# Mech Titan · Legendary

Approval art from the [existing Mech Titan Tripo source](../../../assets-src/models/mech-titan.glb). Original four-port shoulder pods, central visor, armored fists, blocky boots and wide silhouette are retained. No replacement mesh or game change.

- [Original vs. repaint](mech-titan-original-vs-repaint.jpg): matched front, side, rear and overhead battle views.
- [Team paint and motion](mech-titan-team-and-motion.jpg): opposing blue/red enamel proves the cloth-free team mask and shows the six representative keys.
- `mech-titan.blend` packs the editable cleanup master, both LODs, six actions, shade and paint materials. The high LOD is selected at rest; use the Outliner and Action Editor to select a source or clip.

## Art and game handoff

- Legendary identity: bright mid-steel/periwinkle chassis, navy confined to mechanical recesses, warm gold pod lids and mechanical hazard details. Cyan stays in the original visor, pod ports and wrist optics so the face of the unit reads from above. Large team zones cover the tops of shoulders and central hull, plus pauldrons, gauntlets and greaves, not gold trim or optical light colors.
- UVs preserve the original scan charts. Repaint is in one atlas per LOD with RGB painted color and alpha baked soft shading, not opacity. WebP 1,024² high / 512² low, opaque material. The grayscale sidecar provides a cloth-free enamel mask rather than relying on every pale pixel. Legacy global tint behavior is not changed by this art.
- Mobile limits: 16,000 high / 6,000 low. Geometry retains original silhouette; weld split vertices, check floating islands, recalculate outward normals and gently relax scan ripples. Source had one connected hull (no fabricated floating-part removals). Original mesh: 39,294 triangles and 24,141 vertices; cleaned master: 19,543 vertices.
- Original humanoid skeleton convention: 20 editable controls/bones, 19 exported deform joints, at most four normalized influences per vertex. The pods stay with the upper hull; ankle and fist weights are stabilized for solid hard-surface motion. Core exported names remain compatible with the review conventions.
- Six motions at 30 fps: idle (0–60, loop), walk (0–32, in-place loop), attack (0–30, impact frame 9), hit (0–12), death (0–40), deploy (0–20). The visual keys and anticipation use the project’s brawler motion as a base with restrained metallic torso, shoulder and ankle articulation; no combat-timing changes.
- Forward is glTF +Z; feet are at the origin in a height-one rest pose. Both LODs share the same clips and UV layout. This folder is only the render and model source handoff, not a live asset replacement.

| LOD | Triangles | Embedded WebP | Full GLB |
|---|---:|---:|---:|
| High | 15,998 | 288,202 B | 1,208,404 B |
| Low | 5,998 | 107,038 B | 574,664 B |

Measured in-place walk stride: 0.2014 × rest height per step. The exported geometry is standard glTF with EXT_texture_webp for the single packed texture. Real mobile performance remains part of integration.
