const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.clock.install();
    await page.addInitScript(() => {
      const MB = 1048576;
      const state = { total: 6144 * MB, available: 2048 * MB, sdk: 29, android: '10', kernel: '4.4.205-test', supported: true, managerAvailable: true, busy: false, result: null };
      let protectedPackages = ['com.tencent.mm', 'org.example.retired'];
      const apps = [
        { packageName: 'org.example.game', label: '<img src=x onerror=alert(1)>可爱游戏', automatic: false, protected: false, reason: '' },
        { packageName: 'com.tencent.mm', label: '微信', automatic: false, protected: true, reason: '' },
        { packageName: 'cn.kuwo.player', label: '酷我音乐', automatic: true, protected: true, reason: '酷我音乐' }
      ];
      window.__memory = { state, requests: 0, saves: [], settings: 0, manager: 0, failClean: false, failSave: false, failRead: false };
      const list = () => ({ apps: apps.map(app => ({ ...app, protected: app.automatic || protectedPackages.includes(app.packageName) })), protectedPackages: protectedPackages.slice() });
      window.AndroidAssistant = {
        memoryState: () => JSON.stringify(window.__memory.failRead ? { error: 'denied' } : state),
        memoryApps: () => window.onAssistantResult('memory:apps', list()),
        saveMemoryProtection: raw => {
          window.__memory.saves.push(JSON.parse(raw));
          setTimeout(() => {
            if (window.__memory.failSave) window.onAssistantResult('memory:protection', { error: '拒绝保存' });
            else { protectedPackages = JSON.parse(raw); window.onAssistantResult('memory:protection', list()); }
          }, 80);
        },
        cleanMemory: () => {
          window.__memory.requests++; state.busy = true;
          setTimeout(() => {
            state.busy = false;
            if (window.__memory.failClean) { window.onAssistantResult('memory:clean', { error: '系统未允许清理' }); return; }
            const before = state.available; state.available -= 96 * MB;
            state.result = { at: Date.now(), requested: 1, skipped: 2, failed: 0, before, after: state.available, change: -96 * MB };
            window.onAssistantResult('memory:clean', JSON.parse(JSON.stringify(state)));
          }, 300);
        },
        openMemoryManager: () => { window.__memory.manager++; },
        openMemoryAppSettings: () => { window.__memory.settings++; }
      };
    });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../app/src/main/assets/index.html')).href);
    await page.locator('[data-page=memory]').click();
    assert.match(await page.locator('#memory-platform').textContent(), /Android 10.*4\.4\.205/);
    assert.equal(await page.locator('#memory-available').textContent(), '2.00 GB');
    await page.locator('.memory-protection summary').click();
    assert.equal(await page.locator('.memory-app-row').count(), 3);
    assert.equal(await page.locator('.memory-app-row img').count(), 0, 'application labels must render as text');
    assert.equal(await page.getByRole('checkbox', { name: '保护 酷我音乐', exact: true }).isDisabled(), true);
    await page.getByRole('checkbox', { name: '保护 微信', exact: true }).uncheck();
    assert.equal(await page.locator('#memory-clean').isDisabled(), true);
    await page.clock.runFor(100);
    assert.deepEqual(await page.evaluate(() => window.__memory.saves[0]), ['org.example.retired']);
    await page.evaluate(() => { window.__memory.failSave = true; });
    await page.getByRole('checkbox', { name: '保护 微信', exact: true }).check(); await page.clock.runFor(100);
    assert.equal(await page.getByRole('checkbox', { name: '保护 微信', exact: true }).isChecked(), false);
    assert.match(await page.locator('#memory-status').textContent(), /拒绝保存/);
    await page.locator('#memory-clean').click();
    await page.evaluate(() => document.getElementById('memory-clean').click());
    assert.equal(await page.evaluate(() => window.__memory.requests), 1);
    assert.equal(await page.locator('#memory-clean').isDisabled(), true);
    await page.clock.runFor(350);
    assert.equal(await page.locator('#memory-change').textContent(), '−96 MB');
    assert.equal(await page.locator('#memory-requests').textContent(), '1 个应用');
    assert.match(await page.locator('#memory-result-copy').textContent(), /不代表实际结束数/);
    await page.evaluate(() => { window.__memory.failClean = true; });
    await page.locator('#memory-clean').click(); await page.clock.runFor(350);
    assert.match(await page.locator('#memory-status').textContent(), /系统未允许清理/);
    await page.evaluate(() => { window.__memory.state.sdk = 34; window.__memory.state.android = '14'; window.__memory.state.supported = false; window.__memory.state.managerAvailable = false; });
    await page.locator('#memory-refresh').click();
    assert.equal(await page.locator('#memory-clean').isDisabled(), true);
    assert.equal(await page.locator('#memory-manager').isVisible(), false);
    assert.match(await page.locator('#memory-limit').textContent(), /不允许普通应用/);
    await page.locator('#memory-system-settings').click(); assert.equal(await page.evaluate(() => window.__memory.settings), 1);
    await page.evaluate(() => { Object.assign(window.__memory.state, { sdk: 29, android: '10', supported: true, managerAvailable: true }); });
    await page.locator('#memory-refresh').click(); await page.locator('#memory-manager').click(); assert.equal(await page.evaluate(() => window.__memory.manager), 1);
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
    for (const size of [{ width: 3840, height: 2160 }, { width: 2160, height: 3840 }]) {
      await page.setViewportSize(size);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.screenshot({ path: path.resolve(__dirname, '../.toolchain/memory-' + size.width + '.png') });
    }
    await page.setViewportSize({ width: 360, height: 800 });
    await page.screenshot({ path: path.resolve(__dirname, '../.toolchain/memory-preview.png'), fullPage: true });
    await page.evaluate(() => { window.__memory.failRead = true; }); await page.locator('#memory-refresh').click();
    assert.equal(await page.locator('#memory-summary').isVisible(), false); assert.equal(await page.locator('#memory-clean').isDisabled(), true);
    await page.evaluate(() => { delete window.AndroidAssistant.memoryState; window.openMemory(); });
    assert.match(await page.locator('#memory-status').textContent(), /安卓安装版/);
    assert.deepEqual(errors, []);
    console.log('PASS: Android 10/kernel display, real-delta presentation, repeated clicks, protection persistence/rollback, Android 14 restriction, system manager, missing bridge, errors and mobile/4K layouts.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
