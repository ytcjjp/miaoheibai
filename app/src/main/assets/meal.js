(function () {
  'use strict';
  const $ = id => document.getElementById(id), core = window.MealCore;
  const key = 'miaohb-meals-v1', reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let state = core.fresh(), failed = false, pending = false, animation;
  let category = 'all', onlyFavorites = false, recipeId = null, origin = 'meal', bookScroll = 0;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) state = core.restore(JSON.parse(raw));
  } catch (_) { failed = true; }
  const group = id => core.groups.find(value => value.id === id);
  function el(tag, className, text) {
    const node = document.createElement(tag); if (className) node.className = className;
    if (text !== undefined) node.textContent = text; return node;
  }
  function image(src, alt = '') { const node = el('img'); node.src = src; node.alt = alt; return node; }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function persist(next) {
    try { localStorage.setItem(key, JSON.stringify(next)); state = next; failed = false; return true; }
    catch (_) { window.showAppToast('保存失败，请检查手机可用空间后重试'); return false; }
  }
  function art(recipe, config, className) {
    const box = el('span', className + (recipe && recipe.image ? '' : ' placeholder'));
    box.appendChild(image(recipe && recipe.image || 'icons/' + config.icon + '.svg')); return box;
  }
  function renderMeal() {
    const focusedSlot = document.activeElement && document.activeElement.dataset.mealSwap;
    const grid = $('meal-grid'); clear(grid); grid.classList.toggle('rolling', pending); grid.setAttribute('aria-busy', String(pending));
    core.groups.forEach((config, slot) => {
      const recipe = state.menu ? core.get(state.menu.ids[slot]) : null;
      const card = el('article', 'meal-dish'); card.dataset.category = config.id;
      const open = el('button', 'meal-open'); open.type = 'button'; open.disabled = !recipe || pending;
      open.dataset.mealSlot = String(slot);
      open.setAttribute('aria-label', recipe ? config.name + '：' + recipe.name + '，查看做法' : config.name + '待选择');
      open.appendChild(art(recipe, config, 'meal-art'));
      const copy = el('span', 'meal-dish-copy'); copy.append(el('small', '', config.label), el('strong', '', recipe ? recipe.name : '还没决定'));
      open.appendChild(copy); open.addEventListener('click', () => showRecipe(recipe.id, 'meal')); card.appendChild(open);
      const tools = el('div', 'meal-swap-row'); tools.appendChild(el('span', '', recipe ? '查看做法' : '等猫猫安排'));
      const swap = el('button', 'icon-button'); swap.type = 'button'; swap.dataset.mealSwap = String(slot);
      swap.title = '换一道' + config.name; swap.setAttribute('aria-label', swap.title); swap.disabled = !recipe || pending;
      swap.appendChild(image('icons/shuffle.svg')); swap.addEventListener('click', () => draw(slot)); tools.appendChild(swap); card.appendChild(tools); grid.appendChild(card);
    });
    $('meal-draw').disabled = pending;
    $('meal-draw').setAttribute('aria-busy', String(pending));
    $('meal-draw-label').textContent = pending ? '猫猫正在配菜…' : state.menu ? '换一桌家常菜' : '帮我选一桌';
    $('meal-date').textContent = state.menu ? window.AssistantCore.dateLabel(new Date(state.menu.day + 'T12:00:00')) + ' 的菜单' : '';
    $('meal-today').textContent = window.AssistantCore.dateLabel(new Date());
    $('meal-book-count').textContent = core.recipes.length + ' 道家常菜 · 收藏 ' + state.favorites.length + ' 道';
    if (focusedSlot !== undefined) {
      const button = grid.querySelector('[data-meal-swap="' + focusedSlot + '"]'); if (button && !button.disabled) button.focus();
    }
  }
  function finish() {
    if (!pending) return;
    clearTimeout(animation); pending = false; renderMeal(); $('meal-status').textContent = '这一桌安排好啦。';
  }
  function draw(slot) {
    if (pending) return;
    try {
      const ids = Number.isInteger(slot) ? core.replace(state.menu.ids, slot) : core.draw(state.menu && state.menu.ids);
      if (!persist({ ...state, menu: { day: core.dayKey(new Date()), ids } })) return;
      pending = !reduced.matches; renderMeal(); $('meal-status').textContent = pending ? '' : '这一桌安排好啦。';
      if (pending) animation = setTimeout(finish, 650);
    } catch (_) { window.showAppToast('这次没选好，菜单保持原样，请再试一次'); }
  }
  function renderBook() {
    const results = core.search($('recipe-search').value, category, onlyFavorites ? state.favorites : null);
    $('food-only-favorites').setAttribute('aria-pressed', String(onlyFavorites));
    document.querySelectorAll('[data-food-category]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.foodCategory === category)));
    $('cookbook-total').textContent = core.recipes.length + ' 道家常菜';
    $('cookbook-summary').textContent = (onlyFavorites ? '我的收藏 · ' : '') + '共 ' + results.length + ' 道';
    $('recipe-empty').hidden = !!results.length;
    $('recipe-empty').textContent = onlyFavorites && !state.favorites.length ? '小收藏里还没有菜谱。' : '没找到这道菜，换个菜名或食材试试。';
    const list = $('recipe-list'); clear(list);
    results.forEach(recipe => {
      const config = group(recipe.category), row = el('button', 'recipe-row'); row.type = 'button'; row.dataset.recipe = recipe.id;
      row.appendChild(art(recipe, config, 'recipe-thumb'));
      const copy = el('span', 'recipe-row-copy'); copy.appendChild(el('strong', '', recipe.name));
      copy.appendChild(el('small', '', config.name + (recipe.difficulty ? ' · ' + '★'.repeat(recipe.difficulty) : '') + (state.favorites.includes(recipe.id) ? ' · 已收藏' : '')));
      row.appendChild(copy); row.addEventListener('click', () => showRecipe(recipe.id, 'cookbook')); list.appendChild(row);
    });
  }
  function renderBlocks(parent, blocks) {
    for (const block of blocks) {
      if (block.kind === 'list') {
        const list = el(block.ordered ? 'ol' : 'ul'); if (block.ordered) list.start = block.start;
        for (const item of block.items) { const li = el('li'); renderBlocks(li, item); list.appendChild(li); } parent.appendChild(list);
      } else if (block.kind === 'image') {
        const img = image(block.image, block.alt); img.className = 'recipe-step-photo'; parent.appendChild(img);
      } else parent.appendChild(el(block.kind === 'heading' ? 'h3' : block.kind === 'code' ? 'pre' : 'p', '', block.text));
    }
  }
  function renderFavorite() {
    const button = $('recipe-favorite'), owned = state.favorites.includes(recipeId);
    button.setAttribute('aria-pressed', String(owned)); button.title = owned ? '取消收藏' : '收藏菜谱'; button.setAttribute('aria-label', button.title);
  }
  function showRecipe(id, from) {
    const recipe = core.get(id); if (!recipe) return;
    origin = from; if (from === 'cookbook') bookScroll = window.scrollY; recipeId = id;
    $('recipe-name').textContent = recipe.name;
    $('recipe-meta').textContent = group(recipe.category).name + (recipe.difficulty ? ' · 难度 ' + '★'.repeat(recipe.difficulty) : '');
    $('recipe-source').textContent = recipe.sourceKind === 'home' ? '家常做法由喵黑白整理，用量为 2 人份。' : '菜谱选自 HowToCook《程序员做饭指南》，食材用量沿用原菜谱的参考份量。';
    const credit = (window.RecipePhotoCredits || {})[recipe.image];
    $('recipe-photo-credit').textContent = credit ? '图片：' + credit.author + ' · ' + credit.license + '（经尺寸、格式调整）\n' + credit.page + '\n许可：' + credit.licenseUrl : '图片来自 HowToCook《程序员做饭指南》（Unlicense）。';
    $('recipe-image-note').textContent = recipe.imageNote || '';
    $('recipe-cover').hidden = !recipe.image; if (recipe.image) { $('recipe-cover').src = recipe.image; $('recipe-cover').alt = recipe.name; }
    const content = $('recipe-sections'); clear(content);
    recipe.sections.forEach(section => {
      const part = el('section', 'recipe-section'); part.appendChild(el('h2', '', section.title === '计算' ? '食材用量' : section.title === '操作' ? '制作步骤' : section.title === '附加内容' ? '烹饪小贴士' : section.title));
      renderBlocks(part, section.blocks); content.appendChild(part);
    });
    renderFavorite(); window.showAppPage('recipe-page');
  }
  window.openMeal = function () {
    renderMeal();
    if (failed) { failed = false; window.showAppToast('上次的菜单或收藏无法读取，可以重新选一桌'); }
  };
  window.openCookbook = renderBook;
  window.finishMealDraw = finish;
  window.mealBack = function () {
    if (!$('recipe-page').hidden) {
      if (origin === 'cookbook') { renderBook(); window.showAppPage('cookbook-page'); window.scrollTo(0, bookScroll); }
      else { window.showAppPage('meal-page'); renderMeal(); }
      return true;
    }
    if (!$('cookbook-page').hidden) { window.showAppPage('meal-page'); renderMeal(); return true; }
    return false;
  };
  $('meal-draw').addEventListener('click', () => draw());
  $('recipe-search').addEventListener('input', renderBook);
  $('recipe-clear-search').addEventListener('click', () => { $('recipe-search').value = ''; renderBook(); $('recipe-search').focus(); });
  $('food-only-favorites').addEventListener('click', () => { onlyFavorites = !onlyFavorites; renderBook(); });
  document.querySelectorAll('[data-food-category]').forEach(button => button.addEventListener('click', () => { category = button.dataset.foodCategory; renderBook(); }));
  $('recipe-favorite').addEventListener('click', () => {
    if (!recipeId) return;
    const favorites = state.favorites.includes(recipeId) ? state.favorites.filter(id => id !== recipeId) : [...state.favorites, recipeId];
    if (persist({ ...state, favorites })) renderFavorite();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); });
  window.addEventListener('pagehide', finish);
})();
