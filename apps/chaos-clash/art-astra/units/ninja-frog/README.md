# Ninja Frog

Original crouched amphibian for Chaos Clash. Twin amber eye bulges and chartreuse skin read at battle distance, while a broad enamel-colour fabric cowl, vest, forearm wraps and paired fluttering scarf tails show team ownership before a ground ring is visible. The sly mouth, pale throat, big webbed feet and rolled reed case keep the silhouette playful and recognizably amphibian.

- **Review:** `ninja-frog-turnaround.jpg` shows a blue front and rear, a red battle angle, and a red tongue strike on the same animated asset.
- **Source:** `ninja-frog.blend` packs two editable LODs, the procedural sculpt's geometry, a 21-joint skin, NLA tracks, fixed neutral and team-proof atlases, studio lights and cameras. Low LOD starts hidden.
- **Exports:** `ninja-frog-high.glb` and `ninja-frog-low.glb`, below the source build’s **10,000 / 4,000**-triangle caps, with grounded feet, height one and glTF +Z forward. Each embeds one RGBA colour atlas (1024² high / 512² low). No separate metallic or roughness maps.
- **Timing:** 30 fps actions: `idle`, `walk` (in-place crouch/hop/landing), `attack` (jaw opening and fast extended tongue), `attack_alt` (lower feint and angled strike), `hit`, `death`, `deploy`. Main tongue contact at frame 13. The model does not implement hit detection or gameplay timing.
- **Team colour:** `ninja-frog-team-mask.png` shares the atlas UVs. The mask paints only cloth. Green skin, throat, amber eyes, fixed eye catchlights and pink mouth/tongue remain unchanged.

For a quick preview, swap the image on the material prefixed `team_tint` for `ninja-frog-team-blue-proof.png` or `ninja-frog-team-red-proof.png` (Three.js: sRGB texture, `flipY=false`, white material multiplier). Use the neutral atlas plus mask for runtime tinting. The optional shade texture’s alpha holds authored directional value shading, not offline geometry-specific AO.
