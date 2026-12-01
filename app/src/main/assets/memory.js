(function () {
  'use strict';
  const $ = id => document.getElementById(id), native = window.AndroidAssistant;
  let state = null, apps = [], protectedPackages = [], pending = false, saving = false, pendingAt = 0, timeout;
  function bytes(value) {
    const amount = Math.abs(value);
    return amount >= 1073741824 ? (amount / 1073741824).toFixed(2) + ' GB' : (amount / 1048576).toFixed(0) + ' MB';
  }
  function status(text) { $('memory-status').textContent = text; }
  function supportedBridge() { return native && typeof native.memoryState === 'function'; }
  function render() {
    const busy = pending || !!(state && state.busy);
    $('memory-clean').disabled = !state || !state.supported || busy || saving;
    $('memory-clean').textContent = busy ? '正在请求回收后台…' : '一键整理运存';
    $('memory-clean').setAttribute('aria-busy', String(busy));
    $('memory-refresh').disabled = busy || saving || !supportedBridge();
    $('memory-summary').hidden = !state;
    if (!state) return;
    $('memory-manager').hidden = !state.managerAvailable;
    $('memory-platform').textContent = 'Android ' + state.android + ' · 内核 ' + state.kernel;
    $('memory-available').textContent = bytes(state.available);
    $('memory-total').textContent = '系统总量 ' + bytes(state.total);
    $('memory-used').textContent = '当前占用 ' + bytes(Math.max(0, state.total - state.available));
    $('memory-meter').value = state.total ? Math.max(0, Math.min(100, (state.total - state.available) / state.total * 100)) : 0;
    $('memory-meter').setAttribute('aria-valuetext', $('memory-used').textContent);
    $('memory-limit').textContent = state.supported
      ? '整理可回收的后台应用，系统进程和保护名单会跳过。后台应用可能自行重启；需要接收消息的应用建议保留保护。'
      : '当前安卓版本不允许普通应用结束其他应用的后台进程，请使用手机自带管家或系统应用管理。';
    const result = state.result;
    $('memory-result').hidden = !result;
    if (result) {
      $('memory-before').textContent = bytes(result.before); $('memory-after').textContent = bytes(result.after);
      $('memory-change').textContent = (result.change > 0 ? '+' : result.change < 0 ? '−' : '') + bytes(result.change);
      $('memory-requests').textContent = result.requested + ' 个应用';
      $('memory-result-copy').textContent = '跳过保护 ' + result.skipped + ' 个，请求失败 ' + result.failed + ' 个。请求数不代表实际结束数；运存变化是两次系统快照的差值，也会受其他应用活动影响。';
    }
    document.querySelectorAll('.memory-app-row input').forEach(input => { input.disabled = busy || saving || input.dataset.automatic === 'true'; });
  }
  function refresh() {
    if (!supportedBridge()) { state = null; render(); status('运存信息和清理功能需要在安卓安装版中使用。'); return; }
    try {
      const next = JSON.parse(native.memoryState());
      if (next.error || !Number.isFinite(next.total) || next.total <= 0 || !Number.isFinite(next.available) || next.available < 0) throw new Error(next.error || '系统未提供有效运存信息');
      state = next;
      if (pending && next.result && next.result.at > pendingAt) { pending = false; clearTimeout(timeout); status('本次整理请求已完成。'); }
      render();
    } catch (_) { state = null; render(); status('运存信息读取失败，请点击刷新或使用系统管家。'); }
  }
  function call(method, args) {
    try { if (!native || typeof native[method] !== 'function') throw new Error('unavailable'); native[method].apply(native, args || []); return true; }
    catch (_) { status('此操作需要安卓系统支持，请在手机安装版中使用。'); return false; }
  }
  function renderApps() {
    const list = $('memory-app-list'), query = $('memory-search').value.trim().toLowerCase();
    while (list.firstChild) list.removeChild(list.firstChild);
    let count = 0;
    for (const app of apps) {
      if (query && !(app.label + ' ' + app.packageName).toLowerCase().includes(query)) continue;
      const row = document.createElement('label'); row.className = 'memory-app-row';
      const copy = document.createElement('span'), title = document.createElement('strong'), subtitle = document.createElement('small');
      title.textContent = app.label; subtitle.textContent = app.automatic ? '自动保护 · ' + app.reason : app.packageName;
      copy.appendChild(title); copy.appendChild(subtitle); row.appendChild(copy);
      const input = document.createElement('input'); input.type = 'checkbox'; input.checked = app.protected;
      input.dataset.automatic = String(app.automatic); input.setAttribute('aria-label', '保护 ' + app.label);
      input.addEventListener('change', () => {
        const chosen = new Set(protectedPackages); input.checked ? chosen.add(app.packageName) : chosen.delete(app.packageName);
        saving = true; render();
        if (!call('saveMemoryProtection', [JSON.stringify(Array.from(chosen))])) { saving = false; renderApps(); render(); }
      });
      row.appendChild(input); list.appendChild(row); count++;
    }
    $('memory-app-empty').hidden = count > 0;
    $('memory-app-count').textContent = '可见第三方应用 ' + apps.length + ' 个 · 勾选后清理时跳过';
    render();
  }
  window.receiveMemoryResult = function (topic, result) {
    if (topic === 'clean') {
      pending = false; clearTimeout(timeout);
      if (result.error) status(result.error);
      else { state = result; status(result.result && result.result.requested ? '本次整理请求已完成。' : '没有可提交清理请求的应用，可以查看保护名单或使用系统管家。'); }
      refresh(); render();
    } else {
      saving = false;
      if (result.error) { status('应用列表或保护设置未完成：' + result.error); renderApps(); return; }
      apps = Array.isArray(result.apps) ? result.apps : [];
      protectedPackages = Array.isArray(result.protectedPackages) ? result.protectedPackages : [];
      renderApps();
      if (topic === 'protection') status('保护名单已保存。');
    }
  };
  window.openMemory = function () { refresh(); if (supportedBridge()) call('memoryApps'); };
  $('memory-clean').addEventListener('click', () => {
    if (!state || !state.supported || pending || state.busy || saving) return;
    pendingAt = state.result ? state.result.at : 0; pending = true; status('正在向系统请求回收后台，稍后读取运存变化…'); render();
    if (!call('cleanMemory')) { pending = false; render(); return; }
    timeout = setTimeout(() => { pending = false; refresh(); status(state && state.busy ? '系统仍在处理，可稍后回来查看。' : '未收到完成回执，请刷新查看系统状态。'); }, 15000);
  });
  $('memory-refresh').addEventListener('click', () => { refresh(); if (supportedBridge()) call('memoryApps'); });
  $('memory-manager').addEventListener('click', () => call('openMemoryManager'));
  $('memory-system-settings').addEventListener('click', () => call('openMemoryAppSettings'));
  $('memory-search').addEventListener('input', renderApps);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('memory-page').hidden) refresh(); });
  setInterval(() => { if (!document.hidden && !$('memory-page').hidden) refresh(); }, 5000);
})();
