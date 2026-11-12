// Original cat-head tiles in the same vector style as the app's cat companions.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const output = path.resolve(__dirname, '../app/src/main/assets/link-cats');
const styles = [
  { fur: '#151518', line: '#08080b', eye: '#e9c372', inner: '#73525c' },
  { fur: '#f8fafb', line: '#afbfc9', eye: '#91bfaa', inner: '#e8bbc4' },
  { fur: '#efbd7d', line: '#bd8b59', eye: '#9a7043', inner: '#e8a7a5', pattern: 'stripe' },
  { fur: '#98a8bc', line: '#64788f', eye: '#efcf7b', inner: '#d7b3c4' },
  { fur: '#fff6e9', line: '#bdafa3', eye: '#b2c394', inner: '#e8b4b6', pattern: 'calico' },
  { fur: '#ead5bd', line: '#a68f80', eye: '#91c4d9', inner: '#ba969d', pattern: 'siamese' },
  { fur: '#30313a', line: '#171923', eye: '#a7c39b', inner: '#be93aa', pattern: 'tuxedo' },
  { fur: '#d8dfe1', line: '#9ba9ad', eye: '#7eaeaa', inner: '#ddb9c1', pattern: 'stripe' },
  { fur: '#ba9a7c', line: '#876953', eye: '#d5b56d', inner: '#d4a7a6', pattern: 'stripe' },
  { fur: '#f0dfbc', line: '#bba98a', eye: '#b4a0c7', inner: '#e5b2ba', fold: true },
  { fur: '#fbf6f2', line: '#c9babd', eye: '#a6b4da', inner: '#e4b0c0', pattern: 'bow' },
  { fur: '#f3f7f4', line: '#a7b9ae', eye: '#9dc3ab', inner: '#e1afb9', pattern: 'patch' }
];
function illustration(style) {
  const head = 'M64 34C34 34 15 49 15 76s22 43 49 43 49-16 49-43S94 34 64 34Z';
  let pattern = '';
  if (style.pattern === 'stripe') pattern = '<path d="m50 35 6 15 8-14 8 14 6-15M17 64l14 5-14 6m94-11-14 5 14 6" fill="none" stroke="' + style.line + '" stroke-width="5" stroke-linejoin="round"/>';
  if (style.pattern === 'calico') pattern = '<path d="M14 38q45-18 42 33l-30 15-12-17Z" fill="#dfaa73"/><path d="M114 37Q73 15 74 62l28 18 13-14Z" fill="#42434b"/>';
  if (style.pattern === 'siamese') pattern = '<path d="M64 48c-31-9-48 33-30 48 12 18 48 18 60 0 18-15 1-57-30-48Z" fill="#8e786e"/>';
  if (style.pattern === 'tuxedo') pattern = '<path d="M64 48Q54 77 36 91q25 40 56 0Q74 77 64 48Z" fill="#f6f8f6"/>';
  if (style.pattern === 'patch') pattern = '<path d="M16 39q36-17 41 27 5 28-22 27L15 82Z" fill="#3a3d43"/>';
  const ears = style.fold ? '<path d="M22 57Q4 40 21 35l28 8m30 0 28-8q17 5-1 22"/>' : '<path d="M23 56 20 13q0-8 8-3l27 28m18 0 27-28q8-5 8 3l-3 43"/>';
  const darkFace = style.pattern === 'siamese' || style.fur === '#151518';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><defs><clipPath id="head"><path d="${head}"/></clipPath></defs><g fill="${style.fur}" stroke="${style.line}" stroke-width="2.5" stroke-linejoin="round">${ears}</g>${style.fold ? '' : `<path d="m26 21 3 26 15-8Zm76 0-3 26-15-8Z" fill="${style.inner}"/>`}<path d="${head}" fill="${style.fur}" stroke="${style.line}" stroke-width="2.5"/><g clip-path="url(#head)">${pattern}</g><g fill="${style.eye}"><ellipse cx="43" cy="75" rx="13" ry="16"/><ellipse cx="85" cy="75" rx="13" ry="16"/></g><g fill="#252631"><ellipse cx="44" cy="76" rx="8" ry="13"/><ellipse cx="84" cy="76" rx="8" ry="13"/></g><g fill="#fff"><circle cx="39" cy="69" r="4.5"/><circle cx="80" cy="69" r="4.5"/><circle cx="48" cy="83" r="2"/><circle cx="90" cy="83" r="2"/></g><ellipse cx="29" cy="94" rx="9" ry="4" fill="#e2a9b6" opacity=".65"/><ellipse cx="99" cy="94" rx="9" ry="4" fill="#e2a9b6" opacity=".65"/><path d="m60 94 4 4 4-4" fill="#cf99a7"/><path d="M64 98v3m0 0q-7 8-12 0m12 0q7 8 12 0" fill="none" stroke="${darkFace ? '#cfc2b6' : '#9d858a'}" stroke-width="2" stroke-linecap="round"/><path d="m23 87-14-3m14 11-14 3m96-11 14-3m-14 11 14 3" fill="none" stroke="${style.line}" stroke-width="1.5" stroke-linecap="round"/>${style.pattern === 'bow' ? '<path d="M91 33q-23-25-24-3 3 15 24 3 24 15 25-3-1-22-25 3Z" fill="#d79fb5" stroke="#b67d98" stroke-width="2"/><circle cx="91" cy="33" r="5" fill="#ebc2ce"/>' : ''}</svg>`;
}
(async () => {
  fs.mkdirSync(output, { recursive: true });
  for (let i = 0; i < styles.length; i++) {
    const svg = illustration(styles[i]);
    fs.writeFileSync(path.join(output, 'cat-' + i + '.svg'), svg + '\n');
    await sharp(Buffer.from(svg)).resize(256, 256).png().toFile(path.join(output, 'cat-' + i + '.png'));
  }
  const preview = path.resolve(__dirname, '../.toolchain/link-cats-preview.png');
  const tiles = await Promise.all(styles.map(async (_, i) => ({ input: await sharp(path.join(output, 'cat-' + i + '.svg')).resize(128, 128).png().toBuffer(), left: 24 + (i % 4) * 152, top: 20 + Math.floor(i / 4) * 148 })));
  await sharp({ create: { width: 632, height: 464, channels: 4, background: '#fffaf8' } }).composite(tiles).png().toFile(preview);
  console.log('Rendered twelve original cat heads and a contact sheet.');
})().catch(error => { console.error(error); process.exitCode = 1; });
