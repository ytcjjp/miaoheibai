// Regression coverage for the player panel, now bound exclusively to Kuwo.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.__musicCalls = [];
    const initial = { status: 'paused', volume: 35, title: '酷我的第一首歌', artist: '歌手',
      installed: true, access: true, overlay: false, canPlay: true, canPause: true, canNext: true, canPrevious: true, message: '' };
    const load = () => JSON.parse(localStorage.getItem('test-kuwo') || 'null') || initial;
    const save = value => { localStorage.setItem('test-kuwo', JSON.stringify(value)); return JSON.stringify(value); };
    window.AndroidAssistant = {
      data: () => '{"planner":{"notes":[],"tasks":[],"events":[]},"weather":{}}',
      kuwoState: () => JSON.stringify(load()),
      kuwoControl(action) {
        window.__musicCalls.push(action);
        const state = load();
        if (action === 'toggle') state.status = ['playing', 'loading'].includes(state.status) ? 'paused' : 'playing';
        if (action === 'next') state.title = '酷我的下一首歌';
        if (action === 'previous') state.title = '酷我的上一首歌';
        save(state);
      },
      kuwoVolume: volume => save({ ...load(), volume }),
      kuwoSetup: () => window.__musicCalls.push('setup'),
      kuwoPlaylist: () => window.__musicCalls.push('playlist')
    };
  });
  try {
    await page.goto(pathToFileURL(path.resolve(__dirname, '../app/src/main/assets/index.html')).href);
    await page.locator('[data-page=cat]').click();
    assert.equal(await page.locator('#bgm-title').textContent(), '酷我的第一首歌');
    assert.equal(await page.locator('#bgm-toggle').getAttribute('aria-label'), '播放酷我音乐');
    await page.locator('#bgm-toggle').click();
    await page.waitForFunction(() => document.getElementById('bgm-status').textContent.includes('播放中'));
    assert.equal(await page.locator('#bgm-toggle').getAttribute('aria-label'), '暂停酷我音乐');
    await page.locator('#bgm-next').click();
    await page.waitForFunction(() => document.getElementById('bgm-title').textContent === '酷我的下一首歌');
    await page.locator('#bgm-previous').click();
    await page.waitForFunction(() => document.getElementById('bgm-title').textContent === '酷我的上一首歌');
    await page.locator('#bgm-playlist').click();
    await page.locator('#bgm-connect').click();
    assert.deepEqual(await page.evaluate(() => window.__musicCalls), ['toggle', 'next', 'previous', 'playlist', 'setup']);
    await page.locator('#bgm-volume').evaluate(node => { node.value = '58'; node.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('test-kuwo')).volume === 58);
    await page.reload(); await page.evaluate(() => window.openAssistantPage('cat'));
    assert.equal(await page.locator('#bgm-volume').inputValue(), '58');
    await page.locator('#bgm-toggle').click();
    await page.waitForFunction(() => document.getElementById('bgm-status').textContent.includes('已暂停'));
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem('test-kuwo'));
      state.status = 'loading'; localStorage.setItem('test-kuwo', JSON.stringify(state)); window.refreshBgm();
    });
    assert.equal(await page.locator('#bgm-toggle').getAttribute('aria-label'), '暂停酷我音乐');
    await page.locator('#bgm-toggle').click();
    await page.waitForFunction(() => document.getElementById('bgm-status').textContent.includes('已暂停'));
    for (const [status, message] of [['need_access', '请开启通知使用权以连接酷我'],
      ['not_installed', '请先安装或启用酷我音乐'], ['disconnected', '酷我尚未连接']]) {
      await page.evaluate(({ status, message }) => window.applyKuwoState({ status, message, volume: 0,
        title: '酷我音乐', canPlay: false, canPause: false, canNext: false, canPrevious: false }), { status, message });
      assert.equal(await page.locator('#bgm-status').textContent(), message);
      assert.equal(await page.locator('#bgm-toggle').isDisabled(), true);
      assert.equal(await page.locator('#bgm-next').isDisabled(), true);
      assert.equal(await page.locator('#bgm-previous').isDisabled(), true);
      assert.equal(await page.locator('#bgm-connect').isEnabled(), true);
    }
    await page.evaluate(() => {
      const value = JSON.parse(localStorage.getItem('test-kuwo'));
      value.title = '<img src=x onerror=alert(1)>'; localStorage.setItem('test-kuwo', JSON.stringify(value)); window.refreshBgm();
    });
    assert.equal(await page.locator('#bgm-title img').count(), 0);
    for (const width of [320, 360, 412, 800]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => window.openAssistantPage('cat'));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      const controlsFit = await page.locator('.music-controls').evaluate(node => node.scrollWidth <= node.clientWidth);
      assert.equal(controlsFit, true);
    }
    await page.setViewportSize({ width: 360, height: 800 });
    await page.evaluate(() => {
      const value = JSON.parse(localStorage.getItem('test-kuwo'));
      value.title = '酷我的第一首歌'; localStorage.setItem('test-kuwo', JSON.stringify(value)); window.refreshBgm();
    });
    await page.screenshot({ path: path.resolve(__dirname, '../.toolchain/cat-kuwo-preview.png'), fullPage: true });
    assert.deepEqual(errors, []);
    console.log('PASS: Kuwo play/pause/previous/next, overlay/setup bridge, volume, permission/session errors, safe metadata and four widths.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
