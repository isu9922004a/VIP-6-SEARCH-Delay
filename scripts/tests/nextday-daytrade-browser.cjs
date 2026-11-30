'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {createServer} = require('node:http');
const {resolve, sep, extname} = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const {build} = require('../build-frontend-v924.cjs');

async function main() {
  const root = resolve(__dirname, '../..');
  const read = name => fs.readFile(resolve(root, name));
  const release = JSON.parse(await read('data/nextday-daytrade/latest.json'));
  const official = JSON.parse(await read(release.path));
  const built = build(await read('index.html').then(buffer => buffer.toString('utf8')), {deferFuture: true});
  const artifacts = new Map([['index.html', built.html], ...built.files.map(file => [file.name, file.content])]);
  const types = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
    '.json': 'application/json', '.css': 'text/css'};
  const server = createServer(async (req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).slice(1) || 'index.html';
    const file = resolve(root, name);
    if (!file.startsWith(root + sep)) return res.writeHead(403).end();
    try {
      const body = artifacts.get(name) ?? await fs.readFile(file);
      res.writeHead(200, {'Content-Type': types[extname(name)] || 'application/octet-stream'}).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  let browser;
  try {
    browser = await chromium.launch({executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
      args: ['--no-sandbox']});
    const context = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true,
      hasTouch: true, permissions: ['clipboard-read', 'clipboard-write']});
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    const base = process.env.NEXTDAY_LIVE_URL || 'http://127.0.0.1:' + server.address().port + '/';
    const origin = new URL(base).origin;
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.clock.setFixedTime(new Date(release.date + 'T12:30:00Z'));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base, {waitUntil: 'load'});
    await page.locator('[data-mdock="strategies"]').click();
    await page.locator('[data-msheet-filter="daytrade"]').click();
    const button = page.locator('#dayTradeScanButton');
    assert.match(await button.innerText(), /隔日當沖/);
    let archiveRequests = 0;
    const onRequest = request => { if (new URL(request.url()).pathname.endsWith('/' + release.path)) archiveRequests++; };
    page.on('request', onRequest);
    async function scan(selector = '#dayTradeScanButton') {
      await page.locator(selector).click();
      await page.waitForFunction(() => /已完成 \d+\/\d+ 檔核對/.test(document.querySelector('#dayTradeProgressText').textContent), null, {timeout: 15_000})
        .catch(async err => { throw Error((await page.locator('#dayTradeError').textContent()) || err.message); });
      assert.equal(await page.locator('#dayTradeResult').isVisible(), true);
      assert.match(await page.locator('#dayTradeMeta').innerText(), new RegExp(official.scan.done + '/' + official.scan.total));
    }
    await scan();
    assert.equal(archiveRequests, 1);
    if (!official.scan.candidates.length) {
      assert.match(await page.locator('#dayTradeList').innerText(), /全市場沒有符合條件/);
      assert.equal(await page.locator('#generateDayTradeImageButton').isDisabled(), true);
    }
    await page.locator('#copyDayTradeReportButton').click();
    await page.waitForFunction(() => document.querySelector('#dayTradeImageMessage').textContent, null, {timeout: 8_000});
    assert.match(await page.locator('#dayTradeImageMessage').textContent(), /已複製/);
    const text = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(text.includes(release.date) && text.includes(release.rules));
    await scan();
    assert.equal(archiveRequests, 1);
    await scan('#nextDayRefresh');
    assert.equal(archiveRequests, 2);
    if (!process.env.NEXTDAY_LIVE_URL) {
      await page.route('**/data/nextday-daytrade/archive/*.json', route =>
        route.fulfill({contentType: 'application/json', body: JSON.stringify(official)}));
      await page.locator('#nextDayRefresh').click();
      await page.waitForFunction(() => document.querySelector('#dayTradeError').textContent.includes('指紋'));
      assert.equal(await page.locator('#dayTradeResult').isVisible(), false);
      assert.equal(await page.locator('#copyDayTradeReportButton').isDisabled(), true);
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({date: release.date, stocks: official.scan.total,
      candidates: official.scan.candidates.length, insufficientHistory: official.scan.insufficientHistory,
      certificate: release.contentSha256, browser: 'Chromium', origin}));
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
