(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const bridge = window.AndroidAssistant;
  let state = { title: '酷我音乐', status: 'disconnected', volume: 0,
    message: '请在安卓安装版中连接酷我', canPlay: false, canPause: false, canPrevious: false, canNext: false };
  let volumeTimer, refreshTimer;
  function render() {
    const active = state.status === 'playing' || state.status === 'loading';
    $('bgm-title').textContent = state.title || '酷我音乐';
    const status = state.status === 'playing' ? '播放中' : state.status === 'loading' ? '正在缓冲'
      : state.status === 'paused' ? '已暂停' : '已停止';
    $('bgm-status').textContent = state.message || [state.artist, status].filter(Boolean).join(' · ');
    $('bgm-toggle-icon').src = 'icons/' + (active ? 'pause' : 'play') + '.svg';
    const label = active ? '暂停酷我音乐' : '播放酷我音乐';
    $('bgm-toggle').setAttribute('aria-label', label); $('bgm-toggle').title = label;
    $('bgm-toggle').disabled = !(active ? state.canPause : state.canPlay);
    $('bgm-previous').disabled = !state.canPrevious; $('bgm-next').disabled = !state.canNext;
    $('bgm-volume').disabled = !bridge || !bridge.kuwoVolume;
    if (document.activeElement !== $('bgm-volume')) {
      const volume = Math.max(0, Math.min(100, Number(state.volume) || 0));
      $('bgm-volume').value = String(volume); $('bgm-volume-value').textContent = volume + '%';
    }
  }
  window.applyKuwoState = function (raw) {
    try {
      const result = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!result || typeof result.status !== 'string') throw new Error('invalid state');
      state = result; render();
    } catch (_) { $('bgm-status').textContent = '酷我状态读取失败，请重试'; }
  };
  window.refreshBgm = function () {
    if (!bridge || !bridge.kuwoState) { render(); return; }
    try { window.applyKuwoState(bridge.kuwoState()); }
    catch (_) { $('bgm-status').textContent = '酷我连接暂时不可用'; }
  };
  function command(action) {
    if (!bridge || !bridge.kuwoControl) { window.showAppToast('请在安卓安装版中连接酷我'); return; }
    try {
      bridge.kuwoControl(action);
      clearTimeout(refreshTimer); refreshTimer = setTimeout(window.refreshBgm, 250);
    } catch (_) { window.showAppToast('酷我控制未完成，请重试'); }
  }
  $('bgm-toggle').addEventListener('click', () => command('toggle'));
  $('bgm-previous').addEventListener('click', () => command('previous'));
  $('bgm-next').addEventListener('click', () => command('next'));
  for (const [id, method] of [['bgm-connect', 'kuwoSetup'], ['bgm-playlist', 'kuwoPlaylist']]) {
    $(id).addEventListener('click', () => {
      if (!bridge || !bridge[method]) { window.showAppToast('请在安卓安装版中连接酷我'); return; }
      try { bridge[method](); } catch (_) { window.showAppToast('酷我入口暂时不可用，请重试'); }
    });
  }
  function volume() {
    if (!bridge || !bridge.kuwoVolume) return;
    try { window.applyKuwoState(bridge.kuwoVolume(Number($('bgm-volume').value))); }
    catch (_) { window.showAppToast('媒体音量调整失败，请重试'); }
  }
  $('bgm-volume').addEventListener('input', () => {
    $('bgm-volume-value').textContent = $('bgm-volume').value + '%';
    clearTimeout(volumeTimer); volumeTimer = setTimeout(volume, 100);
  });
  $('bgm-volume').addEventListener('change', () => { clearTimeout(volumeTimer); volume(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) window.refreshBgm(); });
  window.refreshBgm();
  setInterval(() => { if (!$('cat-page').hidden && !document.hidden) window.refreshBgm(); }, 1000);
})();
