# Thunder Rhino · art handoff

Original sculpt for the Legendary ground charger. The procedural game Rhino is the before reference. A long warm ivory horn points out the charge, pale lilac stone-hide gives the model weight, and twin ceramic cells and gold shield rims are visible at the 22° phone camera. Broad shoulders and three distinct toes keep the four-leg silhouette clear. The face stays expressive without squeezing detail into the field view.

- **High:** 12,580 triangles; one 1024² colour + shade RGBA atlas.
- **Low:** 4,980 triangles; one 512² colour + shade RGBA atlas.
- Both GLBs are height-normalized to 1 with ground feet at zero, +Z forward / +Y up, one 20-joint skinned rig, same clips. The packed Blender file keeps the editable rig at authoring size with -Y forward.
- Apply the black/white team mask to team_tint panels only: top of the spine, flank armour plates, hip plating, foreleg patches and cells. Gold horn, eyelights and cyan energy stay independent. Keep the rig opaque; texture alpha stores the shaded value.
- Clips at 30 fps: idle, walk, attack, attack_alt (charge), hit, death, deploy. Contact is Blender frame 17 in attack, frame 15 in attack_alt. The attack pose is not world displacement: use the game's path and align animation to its hit event. Match the walk speed to the runtime movement rate; the quadruped alternates diagonals.
- [Turnaround comparison](thunder-rhino-original-vs-new.jpg), [Blue/red proof](thunder-rhino-team-proof.jpg), [Sunny Park before/after](thunder-rhino-battle-before-after.jpg). No runtime code added.

Electrical pass: independent cyan glow paint on both condensers, the horn rail and the flank insets; jagged crown arcs plus two high-LOD keyed spark branches on their own joints. Pale lilac body and a full wrap of first-read blue or red enamel keep the model visible against the field. The thicker core arcs, big coil tips and bold side streaks stay cyan-white on both teams. [Large battle-camera before/after](thunder-rhino-battle-closeup-before-after.jpg).

[Actual phone-size stock and new comparison](thunder-rhino-phone-scale-review.jpg). Use the supplied larger team mask, not the prototype narrow plates.
