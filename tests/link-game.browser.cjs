const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const sharp = require('sharp');
const core = require('../app/src/main/assets/link-core.js');
const key = 'miaohb-cat-links-v1';

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const load = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const open = () => page.evaluate(() => window.openAssistantPage('link-game'));
  const board = () => page.locator('.link-tile:not(.empty)');
  const tile = index => page.locator('.link-tile[data-index="' + index + '"]');
  async function fixture(cells, elapsed = 12345) {
    const game = { mode: 'cozy', cells, elapsed, hints: 0, shuffles: 0, phase: 'paused' };
    const saved = { version: 1, mode: 'cozy', games: { cozy: game, classic: null }, best: { cozy: 999999, classic: null } };
    assert.equal(core.validSave(saved), true);
    await page.evaluate(saved => sessionStorage.setItem('link-test-fixture', JSON.stringify(saved)), saved);
    await page.reload(); await open();
  }
  try {
    await page.addInitScript(key => {
      const fixture = sessionStorage.getItem('link-test-fixture');
      if (fixture !== null) {
        localStorage.setItem(key, fixture);
        sessionStorage.removeItem('link-test-fixture');
      }
    }, key);
    await page.clock.install({ time: new Date(2026, 10, 12, 15) });
    await page.goto(pathToFileURL(path.resolve(__dirname, '../app/src/main/assets/index.html')).href);
    await page.locator('[data-page=link-game]').click();
    assert.equal(await board().count(), 36);
    assert.equal(await page.locator('#link-mask').isVisible(), false);
    assert.equal(core.validSave(await load()), true);
    let game = (await load()).games.cozy;
    const different = game.cells.findIndex(value => value !== game.cells[0]);
    await tile(0).click(); await tile(different).click();
    assert.equal(await board().count(), 36, 'different cats must not disappear');
    await tile(different).click();
    assert.equal(await page.locator('.selected').count(), 0, 'same tile toggles selection');
    await page.locator('#link-hint').click();
    const pair = await page.locator('.hinted').evaluateAll(nodes => nodes.map(node => Number(node.dataset.index)));
    assert.equal(pair.length, 2); assert.ok(core.route(core.board(game), pair[0], pair[1]));
    await tile(pair[0]).click(); await tile(pair[1]).click();
    assert.equal(await page.locator('#link-route polyline').count(), 1);
    const routeInside = await page.locator('#link-route').evaluate(svg => {
      const rect = svg.getBoundingClientRect();
      return svg.firstChild.getAttribute('points').split(' ').every(point => {
        const [x, y] = point.split(',').map(Number); return x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
      });
    });
    assert.equal(routeInside, true);
    assert.equal((await load()).games.cozy.cells.filter(value => value !== null).length, 34);
    await page.clock.runFor(260);
    assert.equal(await board().count(), 34);
    assert.equal(await page.locator('#link-route polyline').count(), 0);
    const beforeShuffle = (await load()).games.cozy.cells;
    await page.locator('#link-shuffle').click();
    const afterShuffle = (await load()).games.cozy.cells;
    assert.deepEqual(afterShuffle.map(value => value === null), beforeShuffle.map(value => value === null));
    assert.deepEqual(afterShuffle.filter(value => value !== null).sort(), beforeShuffle.filter(value => value !== null).sort());
    assert.ok(core.findMove({ rows: 6, cols: 6, cells: afterShuffle }));
    await page.clock.runFor(5100); await page.locator('#link-pause').click();
    const pausedClock = await page.locator('#link-clock').textContent();
    await page.clock.runFor(15000);
    assert.equal(await page.locator('#link-clock').textContent(), pausedClock);
    assert.equal(await board().first().isDisabled(), true);
    await page.locator('#link-continue').click(); await page.clock.runFor(1500);
    assert.notEqual(await page.locator('#link-clock').textContent(), pausedClock);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal((await load()).games.cozy.phase, 'paused');
    const backgroundTime = (await load()).games.cozy.elapsed;
    await page.clock.runFor(30000);
    await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    assert.equal((await load()).games.cozy.elapsed, backgroundTime, 'time spent in background must not count');
    assert.equal(await page.locator('#link-mask').isVisible(), true);
    await page.locator('#link-continue').click();
    await page.evaluate(() => window.goHome());
    assert.equal((await load()).games.cozy.phase, 'paused');
    await page.reload(); await open();
    assert.equal(await page.locator('#link-mask').isVisible(), true);
    assert.equal(await board().count(), 34);
    await page.locator('[data-link-mode=classic]').click();
    assert.equal(await board().count(), 48);
    await page.locator('[data-link-mode=cozy]').click();
    assert.equal(await board().count(), 34);
    await page.locator('#link-continue').click();
    const oldCells = (await load()).games.cozy.cells;
    await page.locator('#link-restart').click();
    assert.equal(await page.locator('#link-reset').isVisible(), true);
    await page.evaluate(() => window.goHome());
    assert.equal(await page.locator('#link-reset').isVisible(), false);
    assert.equal(await page.locator('#link-game-page').isVisible(), true);
    assert.deepEqual((await load()).games.cozy.cells, oldCells);
    await page.locator('#link-restart').click(); await page.locator('#link-confirm-reset').click();
    assert.equal(await board().count(), 36);
    await page.locator('.link-tile').first().focus(); await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.index), '1');

    const outerPair = Array(36).fill(1); outerPair[0] = 0; outerPair[5] = 0;
    await fixture(outerPair); await page.locator('#link-continue').click();
    await tile(0).click(); await tile(5).click();
    const outerPoints = (await page.locator('#link-route polyline').getAttribute('points')).split(' ').map(point => point.split(',').map(Number));
    assert.equal(outerPoints.length, 4);
    assert.ok(outerPoints[1][1] < outerPoints[0][1], 'connection must use the visible lane above the board');
    assert.ok(outerPoints.every(([x, y]) => x >= 0 && y >= 0));
    await page.clock.runFor(260);
    const lastPair = Array(36).fill(null); lastPair[0] = 5; lastPair[5] = 5;
    await fixture(lastPair); await page.locator('#link-continue').click();
    await tile(0).click(); await tile(5).click(); await page.clock.runFor(260);
    assert.equal(await page.locator('#link-mask').isVisible(), true);
    assert.match(await page.locator('#link-mask-title').textContent(), /找到同伴/);
    assert.equal((await load()).games.cozy.phase, 'won');
    assert.ok((await load()).best.cozy < 999999);
    await page.reload(); await open();
    assert.match(await page.locator('#link-mask-title').textContent(), /找到同伴/);
    await page.locator('#link-continue').click(); assert.equal(await board().count(), 36);
    const locked = Array(36).fill(null); locked[14] = 0; locked[15] = 1; locked[20] = 1; locked[21] = 0;
    assert.equal(core.findMove({ rows: 6, cols: 6, cells: locked }), null);
    await fixture(locked);
    assert.equal((await load()).games.cozy.shuffles, 1, 'deadlocked save must recover automatically');
    assert.ok(core.findMove(core.board((await load()).games.cozy)));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fixture(lastPair); await page.locator('#link-continue').click(); await tile(0).click(); await tile(5).click();
    assert.equal(await page.locator('#link-route polyline').count(), 0);
    assert.equal(await page.locator('#link-mask').isVisible(), true);
    await page.locator('#link-continue').click();

    for (const width of [320, 360, 412, 800]) {
      await page.setViewportSize({ width, height: 800 });
      for (const mode of ['cozy', 'classic']) {
        await page.locator('[data-link-mode=' + mode + ']').click();
        const fits = await page.evaluate(() => {
          const frame = document.getElementById('link-frame').getBoundingClientRect();
          return document.documentElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.link-tile')).every(node => {
            const box = node.getBoundingClientRect(); return Math.abs(box.width - box.height) < 1 && box.left >= frame.left && box.right <= frame.right;
          });
        });
        assert.equal(fits, true, mode + ' must have square stable cells');
      }
    }
    await page.setViewportSize({ width: 360, height: 800 }); await page.locator('[data-link-mode=cozy]').click();
    if (await page.locator('#link-mask').isVisible()) await page.locator('#link-continue').click();
    await page.screenshot({ path: path.resolve(__dirname, '../.toolchain/link-game-preview.png'), fullPage: true });
    await page.evaluate(() => sessionStorage.setItem('link-test-fixture', '{broken')); await page.reload(); await open();
    assert.equal(await board().count(), 36);
    assert.equal(core.validSave(await load()), true);
    await page.evaluate(() => {
      window.__setItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('quota'); };
      window.__toast = window.showAppToast; window.__toastCount = 0;
      window.showAppToast = text => { window.__toastCount++; window.__toast(text); };
    });
    await page.locator('#link-shuffle').click(); assert.equal(await board().count(), 36);
    assert.match(await page.locator('#toast').textContent(), /无法保存/);
    await page.clock.runFor(10500);
    assert.equal(await page.evaluate(() => window.__toastCount), 2);
    await page.clock.runFor(1000);
    assert.equal(await page.evaluate(() => window.__toastCount), 2, 'failed autosaves must not retry every frame');
    await page.evaluate(() => { Storage.prototype.setItem = window.__setItem; window.showAppToast = window.__toast; });
    await page.locator('#link-pause').click(); assert.equal(core.validSave(await load()), true);

    const checksums = new Set();
    for (let i = 0; i < 12; i++) {
      const file = path.resolve(__dirname, '../app/src/main/assets/link-cats/cat-' + i + '.png');
      const stats = await sharp(file).stats(), metadata = await sharp(file).metadata();
      assert.deepEqual([metadata.width, metadata.height], [256, 256]);
      assert.ok(stats.channels[3].max > 200 && stats.channels[3].min === 0);
      checksums.add(require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'));
    }
    assert.equal(checksums.size, 12);
    assert.deepEqual(errors, []);
    console.log('PASS: real matching routes, invalid pairs, hints, shuffle, pause/resume, both saved modes, reset confirmation, keyboard, win/best, deadlock, reduced motion, recovery and four widths.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
