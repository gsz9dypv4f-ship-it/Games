# Chaos Clash | Arcade Portal identity
Bright Toy Enamel: the gold strike between opposing portal waves is the same mark on the outlined wordmark, tiny favicon and player’s Home Screen.

- [Three wordmark concepts](review/concepts-review.jpg) and [finished editable wordmark](identity/chaos-clash-wordmark.svg). Arcade Portal wins on readability, separation at small sizes, and silhouette.
- [Icon proofs](review/icons-review.jpg) show 16/32/64 px and the mask-safe circle. The five PNGs in `app/` are filename- and dimension-matched to existing PWA assets. Editable favicon, standard and maskable masters are in `identity/`.
- [iPhone Home Screen and launch mockup](review/home-screen-and-launch-review.jpg), with loading splash and [exact launch dimensions](review/launch-sizes.json). The `app/` directory has all 15 current native launch PNGs, including iPad. These have no hardcoded progress copy or UI. The editable wordmark and clean illustration master are separate.
- This is an art-only drop. Runtime paths are unchanged; integration can copy the matched names to `public/app/` after approval. The loading WebP is separate from the OS launch images.
