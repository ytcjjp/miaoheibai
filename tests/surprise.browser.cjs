const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const sharp = require('sharp');
const core = require('../app/src/main/assets/surprise-core.js');
const key = 'miaohb-surprises-v1';
const url = pathToFileURL(path.resolve(__dirname, '../app/src/main/assets/index.html')).href;

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 360, height: 800 } });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const open = () => page.evaluate(() => window.openAssistantPage('surprise'));
  try {
    await page.clock.install({ time: new Date(2026, 10, 12, 12) });
    await page.goto(url); await page.locator('[data-page=surprise]').click();
    assert.equal(await page.locator('.surprise-item').count(), 12);
    assert.equal(await page.locator('.surprise-item:not(:disabled)').count(), 0);
    await page.locator('[data-surprise-filter=owned]').click();
    assert.equal(await page.locator('#surprise-gallery-empty').isVisible(), true);
    await page.locator('[data-surprise-filter=all]').click();
    await page.screenshot({ path: path.resolve(__dirname, '../.toolchain/surprise-before.png'), fullPage: true });
    await page.locator('#open-surprise').click();
    assert.equal(await page.locator('#surprise-stage').getAttribute('aria-busy'), 'true');
    assert.equal((await saved()).events.length, 1, 'reward must be saved before the animation');
    await page.evaluate(() => document.getElementById('open-surprise').click());
    assert.equal((await saved()).events.length, 1);
    await page.clock.runFor(800);
    assert.equal(await page.locator('#surprise-reward').isVisible(), false);
    await page.clock.runFor(850);
    assert.equal(await page.locator('#surprise-reward').isVisible(), true);
    assert.equal(await page.locator('#open-surprise').isDisabled(), true);
    assert.equal(await page.locator('#surprise-count').textContent(), '1 / 12');
    await page.locator('.surprise-item:not(:disabled)').click();
    assert.equal(await page.locator('#surprise-detail').isVisible(), true);
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('#close-surprise-detail').evaluate(node => document.activeElement === node), true);
    await page.evaluate(() => window.goHome());
    assert.equal(await page.locator('#surprise-detail').isVisible(), false);
    assert.equal(await page.locator('#surprise-page').isVisible(), true);
    await page.reload(); await open();
    assert.equal(await page.locator('#open-surprise').isDisabled(), true);
    assert.equal(await page.locator('#surprise-count').textContent(), '1 / 12');
    await page.clock.setSystemTime(new Date(2026, 10, 13, 0, 0, 1)); await page.clock.runFor(1100);
    assert.equal(await page.locator('#open-surprise').isEnabled(), true);
    await page.locator('#open-surprise').click(); await page.reload(); await open();
    assert.equal((await saved()).events.length, 2, 'closing during opening must retain exactly one new reward');
    assert.equal(await page.locator('#open-surprise').isDisabled(), true);

    let seeded = core.fresh();
    for (let i = 1; i <= 4; i++) seeded = core.claim(seeded, new Date(2026, 10, i, 12), () => 0).state;
    await page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), { key, value: seeded }); await open();
    assert.equal(await page.locator('#surprise-stamps').textContent(), '3');
    await page.locator('#surprise-exchange').click(); await page.clock.runFor(1650);
    assert.equal(await page.locator('#surprise-stamps').textContent(), '0');
    assert.equal(await page.locator('#surprise-count').textContent(), '2 / 12');
    assert.equal(await page.locator('#open-surprise').isEnabled(), true, 'exchange must not use the daily reward');
    assert.equal(core.valid(await saved()), true);

    const before = JSON.stringify(await saved());
    await page.evaluate(() => { window.__originalSet = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('quota'); }; });
    await page.locator('#open-surprise').click();
    assert.equal(JSON.stringify(await saved()), before);
    assert.match(await page.locator('#surprise-status').textContent(), /未能收好/);
    await page.evaluate(() => { Storage.prototype.setItem = window.__originalSet; });
    await page.locator('#open-surprise').click(); await page.clock.runFor(1650);
    assert.equal((await saved()).events.length, 6);
    for (const width of [320, 360, 412, 800]) {
      await page.setViewportSize({ width, height: 800 }); await open();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.locator('.surprise-item:not(:disabled)').first().click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.locator('#close-surprise-detail').click();
    }
    await page.setViewportSize({ width: 360, height: 800 }); await open();
    await page.locator('#toast').waitFor({ state: 'hidden' });
    await page.screenshot({ path: path.resolve(__dirname, '../.toolchain/surprise-after.png'), fullPage: true });
    await page.evaluate(key => localStorage.setItem(key, '{broken'), key); await open();
    assert.match(await page.locator('#open-surprise').textContent(), /重新读取/);
    await page.locator('#open-surprise').click();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), '{broken', 'corrupt records must never be overwritten');
    await page.evaluate(key => localStorage.removeItem(key), key); await open();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('#open-surprise').click();
    assert.equal(await page.locator('#surprise-stage').getAttribute('aria-busy'), 'false');
    assert.equal((await saved()).events.length, 1);
    for (const item of core.items) {
      const file = path.resolve(__dirname, '../app/src/main/assets/surprises', item.id + '.png');
      const stats = await sharp(file).stats();
      assert.ok(stats.channels[3].max > 200 && stats.channels[3].min === 0, item.id + ' must be visible with transparency');
      const metadata = await sharp(file).metadata();
      assert.deepEqual([metadata.width, metadata.height], [640, 640]);
      assert.ok(fs.existsSync(file.replace('.png', '.svg')));
    }
    assert.deepEqual(errors, []);
    console.log('PASS: daily opening, animation, reload/background persistence, collection, exchange, quota/corruption recovery, reduced motion and four widths.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
