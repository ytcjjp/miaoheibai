# Offline home recipes

Version 1.10.0 contains 78 recipes with 108 local images. 33 original home
recipes with two-person quantities extend the original collection. Existing
IDs remain stable when dishes are renamed or recategorized. Every dish has a
local food photo. Similar-dish references explicitly identify preparation or
ingredient differences in the recipe details.

The original 45 recipes and 83 photos are from
https://github.com/Anduin2017/HowToCook at commit
`308cc8b7dab1da84b20e7fafdf836a715437f582`, under the adjacent Unlicense.
Their finished-dish covers were reviewed; preparation-only covers are excluded.

The importer uses the Marked Markdown parser. Ingredient/tool lists, quantity
calculations, cooking steps, nested notes and preparation photos retain the source
content and order. Introductory nutrition claims and contribution boilerplate are
omitted. Heading labels are simplified in the UI. Difficulty stars are source
estimates; quantities use each original recipe's serving basis.

Imported recipes carry pinned source URLs; original home recipes identify
Miaoheibai as their editor. `photo-sources.json` maps every local
image to its upstream path and output SHA-256. Photos are resized without cropping
to at most 960px and encoded as WebP. Thumbnail crops are for display only; recipe
details show the full image. No remote request is made by the app.

Selections and reviewed cover choices: `tools/recipe-selection.json`.
Run `node tools/import-recipes.cjs` with Marked and Sharp on NODE_PATH and a pinned
sparse checkout at `.toolchain/howtocook-source`. The helper downloads only the
referenced photos using PowerShell. `node tools/render-recipe-preview.cjs` produces
the cover contact sheet under `.toolchain` for visual review.

Home recipes and the requested-category matrix: `tools/home-recipes.json`.
Reviewed photo choices: `tools/home-photo-selection.json`. Run
`node tools/prepare-home-photos.cjs` to retrieve Commons metadata and photos,
then `node tools/import-recipes.cjs` to merge the sources. Resolved provenance
is retained in `tools/home-recipe-photos.json`.

The 24 new Commons photos retain individual Creative Commons licenses, authors,
source pages, original URLs and change notices in `photo-sources.json` and
`photo-credits.js`. Credits are accessible in each recipe. These image licenses
apply to the images, not to the entire app or collection.

Food preparation references for the new recipes:

- Green beans: https://wjw.hubei.gov.cn/bmdt/jkhb/spyy/202105/t20210525_3555672.shtml
- Snails: https://www.chinacdc.cn/jkkp/crb/qtcr/202408/t20240822_294975.html
