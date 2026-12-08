# Trophy Road reward tiles

Seventeen self-contained transparent 128 × 128 SVG masters. `reward-tiles.json` maps the runtime keys and numeric arena indexes to filenames. Trophy Road grants sixteen unique tile keys; Sunny Park (arena index 0) is the starter arena, so its tile serves as the starting landmark, not a claimable reward. Coins and gems intentionally reuse a single image per type; quantities, trophy counts and accessibility labels are live UI text and are not in the art.

The six currency/chest illustrations reuse the approved SVG silhouettes from `art-astra/ui/rewards/assets/`; those shapes are embedded so the new files have no external asset references. Card backs and skins take their colours from their specific economy definitions. Tower skins keep the same tower profile intentionally; card backs use large, different symbols.

`reward-tile-proof.png` shows each tile at 36 px on a light surface and at 48 px on a dark surface. This is a rasterized size and contrast check, not a capture of the integrated game or an iPhone test. No runtime code is included. `build.py` is a staging-only regeneration aid, not an integration dependency.
