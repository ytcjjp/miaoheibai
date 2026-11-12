// Imports a pinned public-domain cookbook into structured offline recipe data.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const sharp = require('sharp');
const selection = require('./recipe-selection.json');
const home = require('./home-recipes.json');
const root = path.resolve(__dirname, '..');
const checkout = path.resolve(root, process.argv.slice(2).find(arg => !arg.startsWith('--')) || '.toolchain/howtocook-source');
const output = path.join(root, 'app/src/main/assets/recipes');
const repository = 'https://github.com/Anduin2017/HowToCook';
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const photos = new Map();
function git(...args) { return execFileSync('git', ['-C', checkout, ...args], { encoding: 'utf8' }).trim(); }
const files = git('-c', 'core.quotepath=false', 'ls-tree', '-r', '--name-only', selection.commit).split('\n');
const tracked = new Set(files);
function photo(href, file, alt) {
  if (/^(?:https?:|data:|\/\/)/i.test(href)) return null;
  const relative = path.posix.normalize(path.posix.join(path.posix.dirname(file), decodeURIComponent(href.split('#')[0])));
  if (!relative.startsWith('dishes/') || !tracked.has(relative)) throw new Error('Missing recipe image: ' + relative);
  const image = 'recipes/photos/' + hash(relative).slice(0, 20) + '.webp';
  photos.set(relative, image);
  return { kind: 'image', image, alt: alt || '' };
}
function plain(tokens = []) {
  return tokens.map(token => token.type === 'image' || token.type === 'html' ? ''
    : token.type === 'br' ? '\n' : token.tokens ? plain(token.tokens) : token.text || token.raw || '').join('');
}
function inlinePhotos(tokens, file) {
  return (tokens || []).flatMap(token => token.type === 'image' ? [photo(token.href, file, token.text)].filter(Boolean)
    : token.tokens ? inlinePhotos(token.tokens, file) : []);
}
function blocks(tokens, file) {
  return tokens.flatMap(token => {
    if (['paragraph', 'text', 'heading'].includes(token.type)) {
      const text = plain(token.tokens || [{ type: 'text', text: token.text }]).trim();
      return [...(text ? [{ kind: token.type === 'heading' ? 'heading' : 'text', text }] : []), ...inlinePhotos(token.tokens, file)];
    }
    if (token.type === 'list') return [{ kind: 'list', ordered: token.ordered, start: token.start || 1,
      items: token.items.map(item => blocks(item.tokens, file)) }];
    if (token.type === 'blockquote') return blocks(token.tokens, file);
    if (token.type === 'code') return [{ kind: 'code', text: token.text }];
    if (token.type === 'table') return [{ kind: 'text', text: [token.header, ...token.rows].map(row => row.map(cell => plain(cell.tokens)).join(' · ')).join('\n') }];
    if (['space', 'hr', 'html'].includes(token.type)) return [];
    throw new Error('Unsupported Markdown block: ' + token.type + ' in ' + file);
  });
}
function textOf(value) {
  return value.flatMap(block => block.text ? [block.text] : block.items ? block.items.map(textOf) : []).join(' ');
}
async function main() {
  if (git('rev-parse', 'HEAD') !== selection.commit) throw new Error('Checkout must match pinned cookbook commit');
  const { lexer } = await import(pathToFileURL(require.resolve('marked')));
  const recipes = [], categoryChanges = {};
  for (const [category, names] of Object.entries(selection.groups)) for (const name of names) {
    const matches = files.filter(file => file.startsWith('dishes/') && file.endsWith('/' + name + '.md'));
    if (matches.length !== 1) throw new Error('Recipe must have one source: ' + name + ' (' + matches.length + ')');
    const file = matches[0], markdown = fs.readFileSync(path.join(checkout, file), 'utf8');
    const tokens = lexer(markdown), sections = []; let section = null;
    for (const token of tokens) {
      if (token.type === 'heading' && token.depth === 2) { section = { title: plain(token.tokens), tokens: [] }; sections.push(section); }
      else if (section) section.tokens.push(token);
    }
    const wanted = sections.filter(part => /原料|工具|计算|操作|附加|注意/.test(part.title));
    const imported = wanted.map(part => ({ title: part.title, blocks: blocks(part.tokens, file).filter(block =>
      !(block.kind === 'text' && /Issue|Pull request/i.test(block.text))) }));
    if (!imported.some(part => /原料/.test(part.title) && part.blocks.length)
        || !imported.some(part => /操作/.test(part.title) && part.blocks.length)) throw new Error('Incomplete recipe: ' + name);
    const ingredients = imported.filter(part => /原料/.test(part.title)).map(part => textOf(part.blocks)).join(' ');
    const topPhotos = tokens.filter(token => token.type === 'paragraph').flatMap(token => inlinePhotos(token.tokens, file));
    const image = selection.covers[name] ? photo(selection.covers[name], file, name).image : topPhotos.length ? topPhotos[0].image : null;
    if (!image) throw new Error('Every recipe needs a dish cover: ' + name);
    const stars = markdown.match(/预估烹饪难度：([★]+)/);
    const update = home.updates[name] || {}, id = hash(file).slice(0, 16);
    if (update.category && update.category !== category) categoryChanges[id] = { from: category, to: update.category };
    recipes.push({ id, name, category, ingredients, difficulty: stars ? stars[1].length : null,
      image, source: repository + '/blob/' + selection.commit + '/' + file.split('/').map(encodeURIComponent).join('/'),
      sourceName: 'HowToCook《程序员做饭指南》', sections: imported, ...update });
  }
  fs.writeFileSync(path.join(root, '.toolchain/recipe-catalog.json'), JSON.stringify({ recipes, photos: Object.fromEntries(photos) }, null, 2));
  console.log('Selected ' + recipes.length + ' recipes; ' + recipes.filter(recipe => recipe.image).length + ' have cover photos, with ' + photos.size + ' images in total.');
  if (process.argv.includes('--catalog')) return;
  fs.mkdirSync(path.join(output, 'photos'), { recursive: true });
  if (photos.size) execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'download-recipe-photos.ps1')],
    { stdio: 'inherit', windowsHide: true });
  let downloaded = 0;
  for (const [file, image] of photos) {
    const target = path.join(root, 'app/src/main/assets', image);
    if (fs.existsSync(target)) continue;
    const bytes = fs.readFileSync(path.join(root, '.toolchain/recipe-downloads', path.basename(image) + '.source'));
    if (bytes.length > 12 * 1024 * 1024) throw new Error('Recipe image too large: ' + file);
    await sharp(bytes).rotate().resize({ width: 960, height: 960, fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toFile(target);
    downloaded++;
    if (downloaded % 10 === 0) console.log('Prepared ' + downloaded + ' recipe photos.');
  }
  const homePhotos = JSON.parse(fs.readFileSync(path.join(__dirname, 'home-recipe-photos.json'), 'utf8'));
  for (const recipe of home.recipes) {
    const cover = homePhotos.covers[recipe.name];
    if (!cover || !fs.existsSync(path.join(root, 'app/src/main/assets', cover.image))) throw new Error('Missing dish photo: ' + recipe.name);
    const list = values => ({ kind: 'list', ordered: false, start: 1, items: values.map(text => [{ kind: 'text', text }]) });
    recipes.push({ id: hash('miaoheibai/home/' + recipe.name).slice(0, 16), name: recipe.name, category: recipe.category,
      aliases: recipe.aliases || [], ingredients: recipe.ingredients.join(' '), difficulty: null,
      image: cover.image, imageNote: cover.note || '', source: null, sourceName: '喵黑白家常做法整理', sourceKind: 'home',
      sections: [ { title: '必备原料和用量（' + home.servings + '人份）', blocks: [list(recipe.ingredients)] },
        { title: '操作', blocks: [{ ...list(recipe.steps), ordered: true }] },
        { title: '附加内容', blocks: [list(recipe.tips)] } ] });
  }
  const data = { version: 1, categoryChanges, source: { repository, commit: selection.commit, license: 'Unlicense' }, recipes };
  fs.writeFileSync(path.join(output, 'data.js'), '(function(root,data){if(typeof module!=="undefined"&&module.exports)module.exports=data;else root.RecipeData=data;})(typeof window!=="undefined"?window:this,' + JSON.stringify(data, null, 2) + ');\n');
  fs.copyFileSync(path.join(checkout, 'LICENSE'), path.join(output, 'LICENSE'));
  const photoSources = { ...Object.fromEntries([...photos].map(([file, image]) => [image, { path: file, sha256: hash(fs.readFileSync(path.join(root, 'app/src/main/assets', image))) }])), ...homePhotos.sources };
  fs.writeFileSync(path.join(output, 'photo-sources.json'), JSON.stringify(photoSources, null, 2) + '\n');
  const used = new Set(Object.keys(photoSources).map(image => path.basename(image)));
  for (const file of fs.readdirSync(path.join(output, 'photos'))) {
    if (/^[a-f0-9]{20}\.webp$/.test(file) && !used.has(file)) fs.unlinkSync(path.join(output, 'photos', file));
  }
  console.log('Imported ' + recipes.length + ' recipes, ' + Object.keys(photoSources).length + ' offline photos: ' + JSON.stringify(Object.fromEntries(Object.keys(selection.groups).map(category => [category, recipes.filter(recipe => recipe.category === category).length]))));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
