# Goo Monster · Salvage Slime

Refinement of the exact Tripo scan in the source model folder. The original serrated grin, shoulder salvage, loose belly gear, oozing claw hands and asymmetric crest still identify the unit. UV-preserving weld, mesh cleanup, gently stabilized normals and normal-map-free enamel paint. Deeper jade cavities, warmer lime crowns and bright yellow face lights read as a single broad shape at phone size.

- **Team paint:** large blue/red shoulder plates, plus chest tags and a small cuff plate. No tint in the lime gel, the yellow grin, eyes, hardware darks or rusted belly gear. The neutral source atlas is intended to be tinted through the supplied linear grayscale mask (white = fully tintable). Do not infer team colour from the character's green hue or change the face glow by team.
- **Render sizes:** 7,998 high and 3,198 low triangles (repo caps 8k/3.2k). Both LODs share one UV layout and an eight-joint skinned squash rig. Packed 1024²/512² WebP albedo atlases with baked shade in alpha (linear data, not transparency). Keep surfaces opaque; normal/rough maps and individual draw calls per armor plate are not required.
- **Placement:** glTF +Y-up, +Z-forward, height ~1 at rest, underside at ground zero. Changes to combat footprint and scaled variants belong in game implementation, not these assets. Load the production animation clips rather than building the legacy automatic rig over the model.

| Clip | Frames at 30 fps | Art intent |
| --- | ---: | --- |
| idle | 0–60 | A looping elastic breath and drifting arms. |
| walk | 0–32 | Two alternating squash–hop beats. Match phase to entity velocity rather than introducing root locomotion. |
| attack | 0–30 | Wind-up and heavy left-palm slam; collision event at **frame 10**. |
| hit | 0–14 | Body and claws recoil, crest follows with a spring. |
| death | 0–42 | Shoulder and crest slacken; melting broad pool settles before despawn. |
| deploy | 0–26 | Short drop, squash contact at frame 8, elastic return. |

Vertical floor corrections are authored, not physical collision changes. The body and crown reshape while arm weights keep the scrap plates anchored. The same authored motions drive both LODs. The editable packed Blender source includes the welded UV-preserving working mesh, both budgeted mesh levels, source shade map, original paint improvements, coloured preview materials and editable actions.

The paired turnaround uses matched camera framing and studio light. Team proof uses dyed plates without a team ring. These figures are asset validations, not a game performance benchmark.
