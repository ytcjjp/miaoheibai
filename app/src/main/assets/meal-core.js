(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(require('./recipes/data.js'), require('./lucky-core.js'));
  else root.MealCore = factory(root.RecipeData, root.LuckyCore);
})(typeof window !== 'undefined' ? window : this, function (data, random) {
  'use strict';
  const groups = [
    { id: 'vegetable', name: '素菜', label: '一素', icon: 'leaf' },
    { id: 'meat', name: '荤菜', label: '一荤', icon: 'drumstick' },
    { id: 'stir', name: '小炒', label: '一小炒', icon: 'cooking-pot' },
    { id: 'soup', name: '汤羹', label: '一汤', icon: 'soup' }
  ];
  const recipes = data.recipes, index = new Map(recipes.map(recipe => [recipe.id, recipe]));
  const fresh = () => ({ version: 1, menu: null, favorites: [] });
  const get = id => index.get(id);
  function validIds(ids) {
    return Array.isArray(ids) && ids.length === groups.length
      && ids.every((id, i) => get(id) && get(id).category === groups[i].id) && new Set(ids).size === groups.length;
  }
  function validDay(day) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const date = new Date(day + 'T12:00:00');
    return Number.isFinite(date.getTime()) && random.dayKey(date) === day;
  }
  function valid(saved) {
    return !!saved && saved.version === 1 && Array.isArray(saved.favorites) && saved.favorites.length <= recipes.length
      && saved.favorites.every(id => index.has(id)) && new Set(saved.favorites).size === saved.favorites.length
      && (saved.menu === null || !!saved.menu && validDay(saved.menu.day) && validIds(saved.menu.ids));
  }
  function restore(saved) {
    if (valid(saved)) return saved;
    if (!saved || !saved.menu || !valid({ ...saved, menu: null }) || !validDay(saved.menu.day)
        || !Array.isArray(saved.menu.ids) || saved.menu.ids.length !== groups.length || new Set(saved.menu.ids).size !== groups.length) throw new Error('Invalid saved menu');
    const ids = saved.menu.ids.slice();
    ids.forEach((id, slot) => {
      const recipe = get(id), change = (data.categoryChanges || {})[id];
      if (!recipe || recipe.category !== groups[slot].id && (!change || change.from !== groups[slot].id)) throw new Error('Invalid saved menu category');
    });
    ids.forEach((id, slot) => {
      if (get(id).category !== groups[slot].id) {
        const replacement = recipes.find(recipe => recipe.category === groups[slot].id && !ids.includes(recipe.id));
        if (!replacement) throw new Error('Cannot update saved menu');
        ids[slot] = replacement.id;
      }
    });
    const next = { ...saved, menu: { ...saved.menu, ids }, favorites: saved.favorites.slice() };
    if (!valid(next)) throw new Error('Invalid saved menu'); return next;
  }
  function choose(category, previous, source) {
    const pool = recipes.filter(recipe => recipe.category === category && recipe.id !== previous);
    if (!pool.length) throw new Error('No dish available');
    return pool[random.randomInt(pool.length, source)].id;
  }
  function draw(previous, source) {
    if (previous !== null && previous !== undefined && !validIds(previous)) throw new Error('Invalid menu');
    return groups.map((group, i) => choose(group.id, previous && previous[i], source));
  }
  function replace(ids, slot, source) {
    if (!validIds(ids) || !Number.isInteger(slot) || slot < 0 || slot >= groups.length) throw new Error('Invalid menu slot');
    const next = ids.slice(); next[slot] = choose(groups[slot].id, ids[slot], source); return next;
  }
  function search(query = '', category = 'all', favorites = null) {
    const terms = String(query).normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
    const owned = favorites === null ? null : new Set(favorites);
    return recipes.filter(recipe => (category === 'all' || recipe.category === category) && (!owned || owned.has(recipe.id))
      && terms.every(term => (recipe.name + ' ' + (recipe.aliases || []).join(' ') + ' ' + recipe.ingredients).normalize('NFKC').toLowerCase().includes(term)));
  }
  return { groups, recipes, get, fresh, valid, restore, validIds, draw, replace, search, dayKey: random.dayKey };
});
