# Offline home recipes

45 selected home recipes and 83 photos from
https://github.com/Anduin2017/HowToCook at commit
`308cc8b7dab1da84b20e7fafdf836a715437f582`, under the adjacent Unlicense.
Every dish has a finished-dish cover photo; preparation-only covers are excluded.

The importer uses the Marked Markdown parser. Ingredient/tool lists, quantity
calculations, cooking steps, nested notes and preparation photos retain the source
content and order. Introductory nutrition claims and contribution boilerplate are
omitted. Heading labels are simplified in the UI. Difficulty stars are source
estimates; quantities use each original recipe's serving basis.

Each recipe carries its pinned source URL. `photo-sources.json` maps every local
image to its upstream path and output SHA-256. Photos are resized without cropping
to at most 960px and encoded as WebP. Thumbnail crops are for display only; recipe
details show the full image. No remote request is made by the app.

Selections and reviewed cover choices: `tools/recipe-selection.json`.
Run `node tools/import-recipes.cjs` with Marked and Sharp on NODE_PATH and a pinned
sparse checkout at `.toolchain/howtocook-source`. The helper downloads only the
referenced photos using PowerShell. `node tools/render-recipe-preview.cjs` produces
the cover contact sheet under `.toolchain` for visual review.
