# Third-party battle model credits

[model-credits.json](model-credits.json) is the source of truth for **Settings → Credits**.
Add a row in the same change that adds a third-party model to the game. Include
separate rows for third-party animations, textures or materials when their credits
differ. Leave out candidates that aren't actually shipped.

- `cardId`: exact Chaos Core card ID.
- `assetTitle`: title from the original source.
- `kind`: `model`, `animation`, `texture` or `material`.
- `author`: the creator or credited rights holder, as requested by the terms.
- `sourceUrl`: HTTPS link to the original asset page, not a temporary download.
- `license`, `licenseUrl`: exact licence name and an HTTPS link to its terms.
- `changes`: what was changed, or `Unmodified`.

Check that the licence applies to the asset itself and permits the planned reuse,
including redistribution in the public source repository. A downloadable asset
does not necessarily have redistribution rights. If its terms require an additional
copyright notice, licence copy, or attribution to a prior adapter, include those
with the asset. Do not add a private original to the repository.
