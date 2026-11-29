'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const archive = require('../../data/enhanced-macd/latest.json');
const market = require('../../data/market/latest.json');

(async () => {
  assert.equal(archive.date, market.tradeDateIso);
  assert.equal(archive.snapshotHash, market.contentSha256);
  const root = path.resolve(__dirname, '../..');
  const origin = 'https://macd-plus.test';
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
    headless: true,
    args: ['--no-sandbox']
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 428, height: 926 }, isMobile: true, hasTouch: true, acceptDownloads: true
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date(archive.date + 'T11:00:00Z'));
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
      Object.defineProperty(navigator, 'share', { configurable: true, value: async ({ files }) => {
        window.__macdShared = {
          files: files.length,
          names: files.map(file => file.name),
          mime: files[0].type,
          signature: [...new Uint8Array(await files[0].slice(0, 3).arrayBuffer())]
        };
      } });
    });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
      if (!file.startsWith(root + path.sep)) return route.abort();
      try {
        const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };
        return await route.fulfill({ path: file, contentType: mime[path.extname(file)] });
      } catch {
        return route.fulfill({ status: 404, body: '' });
      }
    });
    await page.goto(origin + '/', { waitUntil: 'load' });
    await page.locator('#mobileBottomDockV90 [data-mdock="strategies"]').click();
    await page.locator('[data-msheet-filter="macdplus"]').click();
    await page.locator('#macdPlusScanButton').click();
    await page.waitForFunction(() => ShitouMacdPlusUiV1.getLastReport()?.published);
    const ranking = await page.evaluate(() => ShitouMacdPlusUiV1.getLastReport().top.map(row => row.code));
    assert.deepEqual(ranking, archive.result.top8.map(row => row.code));

    await page.locator('#macdPlusImageButton').click();
    await page.waitForFunction(() => ShitouImageShareV1.getState()?.files.length);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#imageDownloadLink').click()]);
    assert.match(download.suggestedFilename(), new RegExp(archive.date + '.*\\.png$'));
    const bytes = await fs.readFile(await download.path());
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG');

    await page.locator('#imageShareButton').click();
    await page.waitForFunction(() => !!window.__macdShared);
    const share = await page.evaluate(() => window.__macdShared);
    assert.equal(share.mime, 'image/jpeg');
    assert.deepEqual(share.signature, [255, 216, 255]);
    assert.ok(share.names.every(name => name.includes(archive.date)));
    await page.locator('.image-modal-close').click();
    assert.equal(await page.evaluate(() => document.body.style.overflow), '');
    assert.equal(await page.evaluate(() => ShitouImageShareV1.getState()), null);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ status: 'PASS', date: archive.date, ranking, png: bytes.length, share }));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
