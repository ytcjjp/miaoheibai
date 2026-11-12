const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const core = require('../app/src/main/assets/meal-core.js');
const data = require('../app/src/main/assets/recipes/data.js');
const photos = require('../app/src/main/assets/recipes/photo-sources.json');
const home = require('../tools/home-recipes.json');
const assetRoot = path.resolve(__dirname, '../app/src/main/assets');
function rng(seed = 1) { return () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; }; }
function inspect(blocks) {
  for (const block of blocks) {
    assert.ok(['text', 'heading', 'list', 'code', 'image'].includes(block.kind));
    if (block.kind === 'list') { assert.ok(block.items.length); block.items.forEach(inspect); }
    else if (block.kind === 'image') assert.ok(photos[block.image]);
    else assert.ok(typeof block.text === 'string' && block.text.trim());
  }
}
test('every imported home recipe has a local cover, ingredients, full instructions, provenance and valid photo checksums', () => {
  assert.equal(core.recipes.length, 78);
  assert.equal(new Set(core.recipes.map(recipe => recipe.id)).size, core.recipes.length);
  for (const category of core.groups) assert.ok(core.recipes.filter(recipe => recipe.category === category.id).length >= 6);
  for (const recipe of core.recipes) {
    assert.ok(photos[recipe.image], recipe.name + ' needs a dish photo');
    assert.ok(recipe.ingredients.trim());
    if (recipe.category === 'vegetable') assert.doesNotMatch(recipe.ingredients, /五花肉|瘦肉|肉末|鸡肉|牛肉|羊肉|火腿|腊肠|虾仁/);
    if (recipe.sourceKind === 'home') { assert.equal(recipe.source, null); assert.equal(recipe.sourceName, '喵黑白家常做法整理'); }
    else assert.ok(recipe.source.startsWith(data.source.repository + '/blob/' + data.source.commit + '/dishes/'));
    assert.ok(recipe.sections.some(section => /原料/.test(section.title) && section.blocks.length));
    assert.ok(recipe.sections.some(section => /操作/.test(section.title) && section.blocks.length));
    recipe.sections.forEach(section => inspect(section.blocks));
  }
  for (const [image, source] of Object.entries(photos)) {
    assert.match(image, /^recipes\/photos\/[a-f0-9]{20}\.webp$/);
    const bytes = fs.readFileSync(path.join(assetRoot, image)); assert.ok(bytes.length > 500);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), source.sha256);
    if (source.kind === 'commons') { assert.ok(source.author); assert.match(source.license, /CC BY|CC0|Public domain/); assert.match(source.licenseUrl, /^https?:\/\/creativecommons.org\//); }
  }
});

test('every requested dish is searchable in the exact requested category, with no duplicate names', () => {
  assert.equal(new Set(core.recipes.map(recipe => recipe.name)).size, 78);
  for (const [category, names] of Object.entries(home.requested)) for (const name of names) {
    const results = core.search(name, category).filter(recipe => recipe.name === name);
    assert.equal(results.length, 1, category + ': ' + name);
  }
  assert.equal(core.search('简易红烧肉')[0].name, '红烧肉');
  assert.equal(core.search('蒜蓉空心菜')[0].name, '炒空心菜');
});

test('an existing menu with reclassified Kung Pao chicken keeps favorites, date and its three unchanged courses', () => {
  const chicken = core.recipes.find(recipe => recipe.name === '宫保鸡丁');
  const oldIds = ['白灼菜心', '宫保鸡丁', '黑椒牛柳', '昂刺鱼豆腐汤'].map(name => core.recipes.find(recipe => recipe.name === name).id);
  const favorites = ['宫保鸡丁', '红烧肉', '炒空心菜'].map(name => core.recipes.find(recipe => recipe.name === name).id);
  const old = { version: 1, favorites, menu: { day: '2026-11-12', ids: oldIds } }, snapshot = JSON.stringify(old);
  assert.equal(core.valid(old), false);
  const restored = core.restore(old);
  assert.equal(core.valid(restored), true); assert.equal(restored.menu.day, old.menu.day);
  assert.deepEqual(restored.favorites, favorites); assert.ok(restored.favorites.includes(chicken.id));
  for (const slot of [0, 2, 3]) assert.equal(restored.menu.ids[slot], oldIds[slot]);
  assert.equal(JSON.stringify(old), snapshot);
  assert.throws(() => core.restore({ ...old, menu: { ...old.menu, ids: oldIds.slice().reverse() } }));
});
test('random meals always include one dish per category and replace all four previous dishes without mutation', () => {
  const source = rng(123); let previous = null; const seen = new Set();
  for (let i = 0; i < 500; i++) {
    const snapshot = JSON.stringify(previous), next = core.draw(previous, source);
    assert.equal(core.validIds(next), true); assert.equal(new Set(next).size, 4);
    if (previous) next.forEach((id, slot) => assert.notEqual(id, previous[slot]));
    assert.equal(JSON.stringify(previous), snapshot); next.forEach(id => seen.add(id)); previous = next;
  }
  assert.equal(seen.size, core.recipes.length);
});
test('changing a single course preserves the other three, and entropy failures preserve the original menu', () => {
  const ids = core.draw(null, rng(5)), snapshot = ids.slice();
  for (let slot = 0; slot < 4; slot++) {
    const next = core.replace(ids, slot, rng(9));
    next.forEach((id, index) => index === slot ? assert.notEqual(id, ids[index]) : assert.equal(id, ids[index]));
    assert.equal(core.validIds(next), true);
  }
  assert.throws(() => core.replace(ids, 4));
  assert.throws(() => core.draw(ids, () => { throw new Error('entropy'); }));
  assert.deepEqual(ids, snapshot);
});
test('search supports ingredients, multiple terms, category intersection and favorites', () => {
  assert.ok(core.search('木耳').some(recipe => recipe.name === '凉拌木耳'));
  assert.ok(core.search('玉米 排骨', 'soup').some(recipe => recipe.name === '玉米排骨汤'));
  assert.equal(core.search('玉米 排骨', 'vegetable').length, 0);
  const recipe = core.recipes[0];
  assert.deepEqual(core.search('', 'all', [recipe.id]), [recipe]);
  assert.deepEqual(core.search('', 'all', []), []);
  assert.deepEqual(core.search('<img src=x onerror=alert(1)>'), []);
});
test('saved menus and favorites reject bad dates, category mismatches, unknown IDs and duplicate favorites', () => {
  const fresh = core.fresh(), ids = core.draw(null, rng(8));
  const saved = { ...fresh, menu: { day: '2026-11-12', ids }, favorites: [ids[1]] };
  assert.equal(core.valid(fresh), true); assert.equal(core.valid(JSON.parse(JSON.stringify(saved))), true);
  assert.equal(core.valid({ ...saved, menu: { day: '2026-02-30', ids } }), false);
  assert.equal(core.valid({ ...saved, menu: { day: '2026-11-12', ids: ids.slice().reverse() } }), false);
  assert.equal(core.valid({ ...saved, favorites: ['missing'] }), false);
  assert.equal(core.valid({ ...saved, favorites: [ids[0], ids[0]] }), false);
  assert.equal(core.valid({ ...saved, version: 2 }), false);
});
