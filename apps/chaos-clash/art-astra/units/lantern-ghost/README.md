# Lantern Ghost | Rare flyer

Original production art for Chaos Clash. No shipped or source Tripo mesh exists for this unit. The native reference is the live game’s procedural high-tier Lantern Ghost (floppy nightcap, eye highlights, worried mouth, curling sheet and carried lantern). The new design keeps that character and enlarges its signature features: the nightcap and scalloped short mantle read the team from above and behind, the broad mint/opal body stays light, and the stand-off brass lantern holds an outsized gold light on both teams.

| Asset | Geometry | Texture / skin |
|---|---:|---|
| `lantern-ghost.high.glb` | 7,070 triangles | One embedded 1024² atlas, one 10-joint skin |
| `lantern-ghost.low.glb` | 3,270 triangles | One embedded 512² atlas, one 10-joint skin |
| `lantern-ghost.blend` | Both LODs and texture variants packed | Neutral maps plus red and blue proofs; Blender Z-up, forward −Y |

GLBs face +Z, Y-up, centred at base with a rest display height of 1 (match the game's high-tier 2.0231 world-unit visual height and +1.56 hover in preview). Each has six 30 fps named clips: `idle` (float), `walk` (forward hover travel), `attack` (lantern swing), `hit` (wisp and body recoil), `death` (poof-ready scale collapse) and `deploy` (float-up and settle). They do not move the unit on the board or provide simulation events. The articulated hat, mantle, lantern hand, opposite sleeve and 2-joint tail work independently over the root/body/head. The occult reveal/visibility effect remains a runtime effect, not included in these art files.

The binary team map covers the entire cap, its binding and the broad mantle; it leaves the face, opal body, seams, pompom and lantern unchanged. The neutral RGB atlas is shared by three material groups (standard / gold emission / team paint). The `shade*` images add a prepainted shade mask to alpha; rendering is opaque. Use proof atlases as visual checks, not as additional textures for each unit on a phone. No transparent fabric, screen-space dependency or required dynamic light. The glowing material can read by itself; an optional bounded additive flash at the authored lantern marker can be used for skill impact without introducing a real light per unit. Prefer low LOD in the default crowded phone view.

`lantern-ghost-before-after.jpg` is a large, matched comparison: native mesh and both new team variants at the 22° vertical battle-camera transform and native hover, with an identical widened optical crop and shared lights in a proof studio. It is not an altered running game. The turnaround and team sheets show larger studio angles and differentiated paint. No game code is included.
