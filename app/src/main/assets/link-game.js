(function () {
  'use strict';
  const $ = id => document.getElementById(id), core = window.LinkCore;
  const key = 'miaohb-cat-links-v1', reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const freshSave = () => ({ version: 1, mode: 'cozy', games: { cozy: null, classic: null }, best: { cozy: null, classic: null } });
  let saved = freshSave(), selected = null, hinted = [], buttons = [], anchor = null, pending = null, matchTimer, focusIndex = 0;
  let resetWasPlaying = false, previousFocus, loadFailed = false, lastSave = 0;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const value = JSON.parse(raw);
      if (!core.validSave(value)) throw new Error('invalid board');
      saved = value;
      Object.values(saved.games).forEach(game => { if (game && game.phase === 'playing') game.phase = 'paused'; });
    }
  } catch (_) { loadFailed = true; }
  const current = () => saved.games[saved.mode];
  const visible = () => !$('link-game-page').hidden && !document.hidden;
  function format(ms) {
    const seconds = Math.floor(ms / 1000), hours = Math.floor(seconds / 3600);
    if (hours >= 100) return '99h+';
    if (hours) return hours + 'h ' + String(Math.floor(seconds / 60) % 60).padStart(2, '0') + 'm';
    return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  }
  function elapsed() { return current().elapsed + (anchor === null ? 0 : Math.max(0, Math.round(performance.now() - anchor))); }
  function capture() {
    if (!current() || anchor === null) return;
    current().elapsed = elapsed(); anchor = current().phase === 'playing' && visible() ? performance.now() : null;
  }
  function save() {
    lastSave = performance.now();
    try { localStorage.setItem(key, JSON.stringify(saved)); }
    catch (_) { window.showAppToast('棋盘暂时无法保存，本局可继续游玩'); }
  }
  function status(text) { $('link-status').textContent = text; }
  function measure() {
    if (!buttons.length || !visible()) return;
    const cell = Math.max(1, ($('link-board').clientWidth - 25) / 6);
    $('link-board').style.setProperty('--link-cell', cell + 'px');
  }
  function keyboard(event, index) {
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6 };
    if (!(event.key in steps) && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    let next = index;
    if (event.key === 'Home') next = current().cells.findIndex(value => value !== null);
    else if (event.key === 'End') { for (let i = current().cells.length - 1; i >= 0; i--) if (current().cells[i] !== null) { next = i; break; } }
    else {
      const step = steps[event.key];
      for (let i = index + step; i >= 0 && i < buttons.length; i += step) {
        if (Math.abs(step) === 1 && Math.floor(i / 6) !== Math.floor(index / 6)) break;
        if (current().cells[i] !== null) { next = i; break; }
      }
    }
    if (next >= 0) { buttons[focusIndex].tabIndex = -1; focusIndex = next; buttons[next].tabIndex = 0; buttons[next].focus(); }
  }
  function render() {
    const game = current(); if (!game) return;
    const remaining = game.cells.filter(value => value !== null).length / 2;
    $('link-clock').textContent = format(elapsed());
    $('link-remaining').textContent = String(remaining);
    $('link-cleared').textContent = String(game.cells.length / 2 - remaining);
    $('link-best').textContent = saved.best[saved.mode] === null ? '最佳用时 · 暂无记录' : '最佳用时 · ' + format(saved.best[saved.mode]);
    document.querySelectorAll('[data-link-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.linkMode === saved.mode)));
    if (buttons.length !== game.cells.length) {
      while ($('link-board').firstChild) $('link-board').removeChild($('link-board').firstChild);
      buttons = game.cells.map((_, index) => {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'link-tile'; button.dataset.index = String(index);
        const image = document.createElement('img'); image.alt = ''; image.draggable = false; button.appendChild(image);
        button.addEventListener('click', () => pick(index)); button.addEventListener('keydown', event => keyboard(event, index));
        $('link-board').appendChild(button); return button;
      });
      focusIndex = 0;
    }
    if (game.cells[focusIndex] === null) focusIndex = Math.max(0, game.cells.findIndex(value => value !== null));
    game.cells.forEach((id, index) => {
      const button = buttons[index], empty = id === null;
      button.classList.toggle('empty', empty); button.classList.toggle('selected', selected === index);
      button.classList.toggle('hinted', hinted.includes(index)); button.disabled = empty || game.phase !== 'playing' || !!pending;
      button.tabIndex = !button.disabled && index === focusIndex ? 0 : -1;
      button.setAttribute('aria-pressed', String(selected === index));
      button.setAttribute('aria-label', '第' + (Math.floor(index / 6) + 1) + '行第' + (index % 6 + 1) + '列 ' + (empty ? '空位' : core.names[id]));
      if (!empty) { button.dataset.tone = String(id % 3); button.firstChild.src = 'link-cats/cat-' + id + '.svg'; }
    });
    const won = game.phase === 'won', paused = game.phase === 'paused';
    $('link-mask').hidden = !!pending || !won && !paused;
    $('link-mask-title').textContent = won ? '猫猫都找到同伴啦！' : '休息一小会儿';
    $('link-mask-copy').textContent = won ? '用时 ' + format(game.elapsed) + ' · 提示 ' + game.hints + ' 次 · 洗牌 ' + game.shuffles + ' 次' : '进度已经收好，回来接着玩。';
    $('link-continue').textContent = won ? '再玩一局' : '继续游戏';
    for (const id of ['link-hint', 'link-shuffle']) $(id).disabled = !!pending || game.phase !== 'playing';
    $('link-pause').disabled = won || !!pending;
    $('link-pause').setAttribute('aria-label', paused ? '继续游戏' : '暂停游戏'); $('link-pause').title = paused ? '继续游戏' : '暂停游戏';
    $('link-pause-icon').src = 'icons/' + (paused ? 'play' : 'pause') + '.svg';
    measure();
  }
  function line(path) {
    const svg = $('link-route'), frame = $('link-frame').getBoundingClientRect(), config = core.modes[saved.mode];
    const points = path.map(point => {
      const cell = buttons[Math.max(0, Math.min(config.rows - 1, point.r)) * 6 + Math.max(0, Math.min(5, point.c))].getBoundingClientRect();
      const x = point.c < 0 ? 5 : point.c >= 6 ? frame.width - 5 : cell.left - frame.left + cell.width / 2;
      const y = point.r < 0 ? 5 : point.r >= config.rows ? frame.height - 5 : cell.top - frame.top + cell.height / 2;
      return x + ',' + y;
    });
    svg.setAttribute('viewBox', '0 0 ' + frame.width + ' ' + frame.height);
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'); polyline.setAttribute('points', points.join(' ')); svg.appendChild(polyline);
  }
  function clearLine() { while ($('link-route').firstChild) $('link-route').removeChild($('link-route').firstChild); }
  function rescue() {
    const game = current();
    if (game.phase === 'won' || core.findMove(core.board(game))) return;
    game.cells = core.reshuffle(core.board(game)); game.shuffles++; save(); status('暂时没有可连的猫猫，已经帮你洗好牌。');
  }
  function finishMatch() {
    if (!pending) return;
    clearTimeout(matchTimer); pending = null; clearLine();
    try { rescue(); } catch (_) { status('洗牌暂未完成，请再试一次。'); }
    render();
  }
  function pick(index) {
    const game = current(); if (!game || game.phase !== 'playing' || pending || game.cells[index] === null) return;
    hinted = []; focusIndex = index;
    if (selected === index) { selected = null; render(); return; }
    if (selected === null) { selected = index; status(''); render(); return; }
    const before = selected, result = core.remove(game, before, index);
    selected = index;
    if (!result) { status(game.cells[before] === game.cells[index] ? '这条路被其他猫猫挡住啦。' : '这两只猫猫不一样，再找找。'); render(); return; }
    capture(); result.game.elapsed = game.elapsed; saved.games[saved.mode] = result.game; selected = null;
    if (result.game.phase === 'won') {
      anchor = null;
      if (saved.best[saved.mode] === null || result.game.elapsed < saved.best[saved.mode]) saved.best[saved.mode] = result.game.elapsed;
    }
    pending = result.path; save(); render(); line(result.path); status('找到一对' + core.names[game.cells[index]] + '！');
    if (reduced.matches) finishMatch(); else matchTimer = setTimeout(finishMatch, 240);
  }
  function pause() {
    if (!current()) return;
    finishMatch(); capture(); anchor = null;
    if (current().phase === 'playing') current().phase = 'paused';
    selected = null; hinted = []; save(); render();
  }
  function resume() {
    if (!current() || current().phase === 'won') return;
    current().phase = 'playing'; anchor = performance.now(); save(); render();
  }
  function newGame() {
    try {
      const game = core.create(saved.mode); saved.games[saved.mode] = game;
      anchor = performance.now(); selected = null; hinted = []; pending = null; clearLine(); save(); render(); status('');
    } catch (_) {
      if (!current()) {
        $('link-mask').hidden = false; $('link-mask-title').textContent = '猫猫还没排好队';
        $('link-mask-copy').textContent = '稍后再试一次。'; $('link-continue').textContent = '重新准备';
        for (const id of ['link-hint', 'link-shuffle', 'link-pause']) $(id).disabled = true;
      }
      window.showAppToast('猫猫还没排好队，请再试一次');
    }
  }
  function closeReset(continueGame) {
    $('link-reset').hidden = true; document.body.classList.remove('sheet-open');
    if (continueGame && resetWasPlaying) resume();
    if (previousFocus && document.contains(previousFocus)) previousFocus.focus();
  }
  window.pauseLinkGame = function () { if (!$('link-reset').hidden) closeReset(false); pause(); };
  window.linkGameBack = function () { if ($('link-reset').hidden) return false; closeReset(true); return true; };
  window.openLinkGame = function () {
    if (!current()) newGame();
    else { try { rescue(); } catch (_) { status('棋盘暂时无法整理，请点击洗牌重试。'); } render(); }
    if (current() && current().phase === 'playing' && anchor === null) anchor = performance.now();
    if (loadFailed) { loadFailed = false; window.showAppToast('旧棋盘无法读取，已经准备了新一局'); }
  };
  $('link-hint').addEventListener('click', () => {
    if (!current() || pending || current().phase !== 'playing') return;
    try {
      rescue(); const pair = core.findMove(core.board(current())); if (!pair) return;
      capture(); current().hints++; hinted = [pair.a, pair.b]; selected = null; save(); render(); status('找到两只' + core.names[current().cells[pair.a]] + '。');
    } catch (_) { window.showAppToast('提示暂时不可用，请重试'); }
  });
  $('link-shuffle').addEventListener('click', () => {
    if (!current() || pending || current().phase !== 'playing') return;
    try {
      const cells = core.reshuffle(core.board(current())); capture(); current().cells = cells; current().shuffles++;
      selected = null; hinted = []; clearLine(); save(); render(); status('猫猫换好位置啦。');
    } catch (_) { window.showAppToast('洗牌未完成，棋盘保持原样，请重试'); }
  });
  $('link-pause').addEventListener('click', () => current() && (current().phase === 'paused' ? resume() : pause()));
  $('link-continue').addEventListener('click', () => !current() || current().phase === 'won' ? newGame() : resume());
  $('link-restart').addEventListener('click', () => {
    if (!current() || current().phase === 'won') { newGame(); return; }
    previousFocus = document.activeElement; resetWasPlaying = current().phase === 'playing'; pause();
    $('link-reset').hidden = false; document.body.classList.add('sheet-open'); $('link-cancel-reset').focus();
  });
  $('link-confirm-reset').addEventListener('click', () => { closeReset(false); newGame(); });
  $('link-cancel-reset').addEventListener('click', () => closeReset(true));
  document.querySelectorAll('[data-link-mode]').forEach(button => button.addEventListener('click', () => {
    if (button.dataset.linkMode === saved.mode) return;
    pause(); saved.mode = button.dataset.linkMode; selected = null; hinted = []; status(''); window.openLinkGame(); save();
  }));
  document.addEventListener('keydown', event => {
    if ($('link-reset').hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); closeReset(true); }
    if (event.key === 'Tab') {
      const first = $('link-cancel-reset'), last = $('link-confirm-reset');
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) window.pauseLinkGame(); });
  window.addEventListener('pagehide', window.pauseLinkGame);
  window.addEventListener('resize', measure);
  if (window.ResizeObserver) new ResizeObserver(measure).observe($('link-board'));
  setInterval(() => {
    if (current() && anchor !== null && visible()) {
      $('link-clock').textContent = format(elapsed());
      if (performance.now() - lastSave > 10000) { capture(); save(); }
    }
  }, 250);
})();
