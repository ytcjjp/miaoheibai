const path = require('node:path');
const sharp = require('sharp');
const { recipes } = require('../app/src/main/assets/recipes/data.js');
const root = path.resolve(__dirname, '..');
const escaped = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
(async () => {
  const layers = [];
  for (let i = 0; i < recipes.length; i++) {
    const recipe = recipes[i], left = 12 + i % 6 * 186, top = 12 + Math.floor(i / 6) * 151;
    layers.push({ input: await sharp(path.join(root, 'app/src/main/assets', recipe.image)).resize(174, 118, { fit: 'contain', background: '#fffaf8' }).png().toBuffer(), left, top });
    layers.push({ input: await sharp({ text: { text: escaped((i + 1) + '. ' + recipe.name), font: 'Microsoft YaHei 12', width: 174, height: 24, rgba: true, align: 'center' } }).png().toBuffer(), left, top: top + 121 });
  }
  await sharp({ create: { width: 1128, height: 24 + Math.ceil(recipes.length / 6) * 151, channels: 4, background: '#fffaf8' } }).composite(layers).png().toFile(path.join(root, '.toolchain/recipe-photo-preview.png'));
})().catch(error => { console.error(error); process.exitCode = 1; });
