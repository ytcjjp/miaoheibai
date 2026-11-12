(function () {
  'use strict';
  const $ = id => document.getElementById(id), core = window.SurpriseCore;
  const key = 'miaohb-surprises-v1';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let state = core.fresh(), selected = null, pending = null, finishTimer, failed = false, filter = 'all', lastDay = '';
  let previousFocus;
  function read() {
    const raw = localStorage.getItem(key);
    const saved = raw === null ? core.fresh() : JSON.parse(raw);
    if (!core.valid(saved)) throw new Error('invalid saved collection');
    return saved;
  }
  function art(id) { return 'surprises/' + id + '.svg'; }
  function item(id) { return core.items.find(value => value.id === id); }
  function cats(revealed) {
    const image = $('cat-home-image').getAttribute('src') || 'cat/cat_idle_pink.svg';
    $('surprise-cats').src = revealed ? image.replace(/cat_(?:idle|sleeping)_/, 'cat_happy_') : image;
    const caption = $('cat-home-caption').textContent.split(' · ')[0] || '小墨和小银';
    $('surprise-caption').textContent = caption + '带回来的小礼物';
  }
  function gallery(summary) {
    const list = $('surprise-gallery');
    while (list.firstChild) list.removeChild(list.firstChild);
    for (const gift of core.items) {
      const owned = summary.owned[gift.id];
      if (filter === 'owned' && !owned) continue;
      const button = document.createElement('button'); button.type = 'button';
      button.className = 'surprise-item' + (owned ? '' : ' locked');
      button.disabled = !owned; button.dataset.gift = gift.id;
      const image = document.createElement('img'); image.src = art(gift.id); image.alt = '';
      const name = document.createElement('strong'); name.textContent = owned ? gift.name : '尚未发现';
      const count = document.createElement('small'); count.textContent = owned ? '收好 ' + owned.count + ' 件' : '???';
      button.appendChild(image); button.appendChild(name); button.appendChild(count);
      if (owned) button.addEventListener('click', () => details(gift.id));
      list.appendChild(button);
    }
    $('surprise-gallery-empty').hidden = !(filter === 'owned' && summary.count === 0);
    document.querySelectorAll('[data-surprise-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.surpriseFilter === filter)));
  }
  function render() {
    const summary = core.inspect(state), today = core.dayKey(new Date());
    lastDay = today;
    if (!pending && selected && selected.day !== today) selected = null;
    const hasDaily = !!summary.days[today];
    const gift = selected ? item(selected.id) : null;
    $('surprise-day').textContent = window.AssistantCore.dateLabel(new Date());
    $('surprise-count').textContent = summary.count + ' / ' + core.items.length;
    $('surprise-stamps').textContent = String(summary.stamps);
    $('surprise-stage').classList.toggle('revealed', !!gift && !pending);
    $('surprise-stage').classList.toggle('opening', !!pending);
    $('surprise-stage').setAttribute('aria-busy', String(!!pending));
    document.querySelectorAll('.surprise-box-layer').forEach(node => { node.hidden = !!gift && !pending; });
    $('surprise-reward').hidden = !gift || !!pending;
    if (gift) $('surprise-reward').src = art(gift.id);
    $('surprise-title').textContent = pending ? '里面会是什么呢？' : gift ? gift.name : '今天的小包裹';
    $('surprise-story').textContent = pending ? '两只小猫已经迫不及待啦。' : gift ? gift.story : '小黑和小白悄悄藏了一点小惊喜。';
    $('surprise-reward-note').textContent = pending || !gift ? '' : selected.type === 'exchange' ? '爪印换来的新收藏'
      : summary.owned[gift.id].count > 1 ? '重复的小礼物变成了 1 个爪印' : '新发现，放进小收藏啦';
    $('open-surprise').disabled = !!pending || hasDaily;
    $('open-surprise').textContent = pending ? '正在拆小包裹…' : hasDaily ? '今天的礼物收好啦' : '拆开今天的小包裹';
    $('surprise-exchange').disabled = !!pending || failed || summary.stamps < core.cost || summary.count === core.items.length;
    $('surprise-exchange-balance').textContent = summary.count === core.items.length ? '小收藏集齐啦' : '爪印 ' + summary.stamps + ' / ' + core.cost;
    $('surprise-home-status').textContent = (hasDaily ? '今天已收好' : '今日小包裹待拆') + ' · 收藏 ' + summary.count + '/' + core.items.length;
    if (!failed) $('surprise-status').textContent = pending ? '小猫正在拆开礼物…' : hasDaily ? '明天还会带来新的小包裹。' : '';
    cats(!!gift && !pending); gallery(summary);
  }
  function error(message) {
    $('surprise-status').textContent = message;
    window.showAppToast(message);
  }
  function load() {
    try {
      state = read(); failed = false;
      const summary = core.inspect(state), today = core.dayKey(new Date());
      selected = summary.last && summary.last.day === today ? summary.last : summary.days[today] || null;
      render(); return true;
    } catch (_) {
      failed = true; $('open-surprise').disabled = false; $('open-surprise').textContent = '重新读取小收藏';
      $('surprise-exchange').disabled = true;
      error('小收藏暂时无法读取，请重试'); return false;
    }
  }
  function finish() {
    if (!pending) return;
    clearTimeout(finishTimer); selected = pending.event; pending = null; render();
  }
  function open(exchange) {
    if (pending) return;
    if (failed) { load(); return; }
    try {
      const current = read();
      const result = exchange ? core.exchange(current, new Date()) : core.claim(current, new Date());
      // Commit the reward before the animation, so leaving or closing the app cannot lose it.
      if (!result.repeated) localStorage.setItem(key, JSON.stringify(result.state));
      state = result.state; selected = result.event;
      if (result.repeated) { render(); return; }
      pending = result; render();
      if (reduced.matches) finish(); else finishTimer = setTimeout(finish, 1600);
    } catch (_) { error(exchange ? '兑换未完成，爪印未扣除，请重试' : '小包裹未能收好，请重试'); }
  }
  function details(id) {
    const gift = item(id), owned = core.inspect(state).owned[id];
    if (!gift || !owned) return;
    previousFocus = document.activeElement;
    $('surprise-detail-heading').textContent = gift.name;
    $('surprise-detail-image').src = art(id);
    $('surprise-detail-story').textContent = gift.story;
    $('surprise-detail-meta').textContent = '初次收好：' + owned.day.replace(/-/g, '/') + ' · 一共 ' + owned.count + ' 件';
    $('surprise-detail').hidden = false; document.body.classList.add('sheet-open'); $('close-surprise-detail').focus();
  }
  function close() {
    $('surprise-detail').hidden = true; document.body.classList.remove('sheet-open');
    if (previousFocus && document.contains(previousFocus)) previousFocus.focus();
  }
  window.surpriseBack = function () { if ($('surprise-detail').hidden) return false; close(); return true; };
  window.openSurprise = function () { if (pending) render(); else load(); };
  $('open-surprise').addEventListener('click', () => open(false));
  $('surprise-exchange').addEventListener('click', () => open(true));
  $('close-surprise-detail').addEventListener('click', close);
  document.querySelectorAll('[data-surprise-filter]').forEach(button => button.addEventListener('click', () => {
    filter = button.dataset.surpriseFilter; gallery(core.inspect(state));
  }));
  document.addEventListener('keydown', event => {
    if ($('surprise-detail').hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    if (event.key === 'Tab') { event.preventDefault(); $('close-surprise-detail').focus(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); else if (!$('surprise-page').hidden) load(); });
  window.addEventListener('storage', event => { if (event.key === key && !pending) load(); });
  setInterval(() => { if (!document.hidden && lastDay !== core.dayKey(new Date()) && !pending) load(); }, 1000);
  try { state = read(); render(); } catch (_) { failed = true; }
})();
