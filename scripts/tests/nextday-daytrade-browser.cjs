'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {createHash} = require('node:crypto');
const {createServer} = require('node:http');
const {resolve, sep, extname} = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const {build} = require('../build-frontend-v924.cjs');

async function main() {
  const root = resolve(__dirname, '../..');
  const read = name => fs.readFile(resolve(root, name));
  const release = JSON.parse(await read('data/nextday-daytrade/latest.json'));
  const official = JSON.parse(await read(release.path));
  const market=JSON.parse(await read('data/market/latest.json'));
  const liquidity=await require('../fixtures/liquidity-v957-ui.cjs').currentLiquidity(root,market);
  const {filterDaytradeScanLiquidity}=await import('../../strategy-liquidity-v957.mjs');
  const admitted=filterDaytradeScanLiquidity(official.scan,liquidity);
  const officialCandidates = admitted.candidates.length;
  const built = build(await read('index.html').then(buffer => buffer.toString('utf8')), {deferFuture: true});
  const artifacts = new Map([['index.html', built.html], ...built.files.map(file => [file.name, file.content])]);
  artifacts.set('data/strategy-liquidity/latest.json',JSON.stringify(liquidity));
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
    const context = await browser.newContext({acceptDownloads: true, viewport: {width: 390, height: 844}, isMobile: true,
      hasTouch: true, permissions: ['clipboard-read', 'clipboard-write']});
    const page = await context.newPage();
    // This smoke test counts fetches from the manual scan and tests its cache
    // and revalidation. The separate post-close dashboard tests own its
    // IntersectionObserver warmup; don't count that background consumer here.
    await page.addInitScript(() => {
      const NativeObserver = window.IntersectionObserver;
      window.IntersectionObserver = class extends NativeObserver {
        observe(target) {
          if (!target.matches('.postclose-rank933')) super.observe(target);
        }
      };
    });
    page.setDefaultTimeout(8_000);
    const base = process.env.NEXTDAY_LIVE_URL || 'http://127.0.0.1:' + server.address().port + '/';
    const origin = new URL(base).origin;
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    assert.equal(market.tradeDateIso,release.date);
    assert.equal(market.contentSha256,release.marketSha256);
    // Run the browser after both the official close and the actual recorded
    // capture, including a legitimate later recovery. Do not alter the archive.
    const capture=Date.parse(market.generatedAt), sessionsEvening=Date.parse(release.date+'T12:30:00Z');
    assert.ok(Number.isFinite(capture));
    const verifiedClock=new Date(Math.max(sessionsEvening,capture+1000));
    await page.clock.setFixedTime(verifiedClock);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base, {waitUntil: 'load'});
    const version = require('../../version-v50.js').displayCode;
    assert.equal(await page.evaluate(() => ShitouReleaseV50.displayCode), version);
    for (const [filter, control] of Object.entries({
      momentum: 'momentumScanButton', strong: 'strongStockScanButton', mainforce: 'mainForceLifelineRun',
      lowbase: 'lowBaseRun', macdplus: 'macdPlusScanButton', daytrade: 'dayTradeScanButton',
    })) {
      await page.locator('[data-mdock="strategies"]').click();
      await page.locator('[data-msheet-filter="' + filter + '"]').click();
      await page.locator('#' + control).waitFor({state: 'visible'});
    }
    const button = page.locator('#dayTradeScanButton');
    assert.match(await button.innerText(), /隔日當沖/);
    assert.equal(await page.evaluate(() => typeof window.runDayTradeScanV1), 'undefined');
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
    const sessionEnd=Date.parse(release.date+'T00:00:00+08:00')+86400000;
    if(capture>=sessionEnd){
      await page.clock.setFixedTime(new Date(capture-1000));
      await button.click();
      await page.waitForFunction(()=>document.querySelector('#dayTradeError')?.textContent.includes('跨日補抓')&&
        !document.querySelector('#dayTradeScanButton').disabled);
      assert.equal(archiveRequests,0,'the snapshot cannot be used before the official recovery was captured');
      assert.equal(await page.locator('#dayTradeResult').isVisible(),false);
      await page.clock.setFixedTime(verifiedClock);
    }
    await scan();
    assert.equal(archiveRequests, 1);
    if (!admitted.candidates.length) {
      assert.match(await page.locator('#dayTradeList').innerText(), /全市場沒有符合條件/);
      assert.equal(await page.locator('#generateDayTradeImageButton').isDisabled(), true);
    }
    const observed = official.scan.auditRows.filter(row => row.status === 'FAIL' &&
      row.reason === '無符合成本及停損條件的近端計畫' && liquidity.records[row.code]?.daytrade.pass);
    const watch = page.locator('#dayTradeObservations');
    if (observed.length) {
      assert.match(await watch.locator('summary').innerText(), new RegExp('觀察名單 ' + observed.length + ' 檔'));
      await watch.locator('summary').click();
      assert.equal(await watch.locator('li').count(), observed.length);
      for (const row of observed) assert.match(await watch.innerText(), new RegExp(row.code + ' ' + row.name));
      assert.equal(await watch.locator('button').count(), 0);
    } else {
      assert.equal(await watch.count(), 0);
    }
    // The scan scrolls to the results header. Bring the export control into
    // view after the observation list and fonts have settled, as on a phone.
    const copyReport = page.locator('#copyDayTradeReportButton');
    await copyReport.evaluate(async button => {
      await document.fonts.ready;
      button.scrollIntoView({block:'center', behavior:'instant'});
    });
    await copyReport.tap();
    await page.waitForFunction(() => document.querySelector('#dayTradeImageMessage').textContent, null, {timeout: 8_000});
    assert.match(await page.locator('#dayTradeImageMessage').textContent(), /已複製/);
    const text = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(text.includes(release.date) && text.includes(release.rules));
    await scan();
    assert.equal(archiveRequests, 1);
    await scan('#nextDayRefresh');
    assert.equal(archiveRequests, 2);
    if (!process.env.NEXTDAY_LIVE_URL) {
      const pattern = '**/data/nextday-daytrade/archive/*.json';
      let waiting;
      const arrived = new Promise(resolve => { waiting = resolve; });
      let releaseRequest;
      const blocked = new Promise(resolve => { releaseRequest = resolve; });
      await page.route(pattern, async route => {
        waiting();
        await blocked;
        await route.abort().catch(() => {});
      });
      await page.locator('#nextDayRefresh').click();
      await arrived;
      assert.equal(await button.isDisabled(), true);
      await page.locator('#dayTradeStopButton').click();
      await page.waitForFunction(() => document.querySelector('#dayTradeError').textContent.includes('已停止') &&
        !document.querySelector('#dayTradeScanButton').disabled);
      assert.equal(await button.isEnabled(), true);
      assert.equal(await page.locator('#dayTradeResult').isVisible(), false);
      releaseRequest();
      await page.unroute(pattern);

      await page.route(pattern, route =>
        route.fulfill({contentType: 'application/json', body: JSON.stringify(official)}));
      await page.locator('#nextDayRefresh').click();
      await page.waitForFunction(() => document.querySelector('#dayTradeError').textContent.includes('指紋'));
      assert.equal(await page.locator('#dayTradeResult').isVisible(), false);
      assert.equal(await page.locator('#copyDayTradeReportButton').isDisabled(), true);
      await page.unroute(pattern);

      // The verified real session has zero candidates. Replay one engine-
      // generated candidate to verify both rendered PNG variants and share.
      const {evaluateNextDay} = await import('../../nextday-daytrade-v1.mjs');
      const point = official.scan.auditRows.find(row => row.status === 'FAIL'&&liquidity.records[row.code]?.daytrade.pass);
      // Synthetic prices are used only in this intercepted browser fixture.
      // Take dates from the preceding completed trading sessions, not the
      // current month: on December 1 the old fixture created future bars.
      const manifest = JSON.parse(await read('data/research/manifest.json'));
      assert.equal(manifest.date, release.date, 'fixture manifest must match the verified session');
      const sessions = manifest.researchSessions.slice(-21);
      assert.equal(sessions.length, 21);
      assert.equal(sessions.at(-1), release.date);
      assert.ok(sessions.every((date, i) => date <= release.date && (!i || date > sessions[i-1])));
      assert.ok(point, 'verified archive must contain a FAIL row for synthetic UI replay');
      const bars = sessions.map(date => ({
        date, open: 99, high: 105, low: 99, close: 100, volume: 1_200_000, turnover: 120_000_000,
      }));
      bars[20] = {...bars[20], open: 100, high: 101.2, low: 99.8, close: 101, volume: 1_800_000};
      const evaluated = evaluateNextDay({bars, date: release.date, eligible: true, restricted: false});
      assert.equal(evaluated.status, 'CANDIDATE', evaluated.reason);
      const invalid = bars.map(b => ({...b}));
      invalid[0].date = invalid[1].date;
      assert.equal(evaluateNextDay({bars:invalid,date:release.date,eligible:true,restricted:false}).status,'INSUFFICIENT_DATA');
      Object.assign(point, evaluated);
      official.scan.candidates.push(point);
      const raw = JSON.stringify(official);
      const digest = createHash('sha256').update(raw).digest('hex');
      const path = release.path.replace(release.contentSha256, digest);
      await page.route('**/data/nextday-daytrade/latest.json', route =>
        route.fulfill({json: {...release, contentSha256: digest, path}}));
      await page.route(pattern, route => route.fulfill({contentType: 'application/json', body: raw}));
      await page.evaluate(() => {
        window.nextdayShares = [];
        Object.defineProperty(navigator, 'canShare', {configurable: true, value: () => true});
        Object.defineProperty(navigator, 'share', {configurable: true, value: async payload =>
          window.nextdayShares.push(payload.files.map(file => ({name: file.name, type: file.type, size: file.size})))});
      });
      await scan('#nextDayRefresh');
      assert.match(await page.locator('#dayTradeList').innerText(), /淨賺賠比/);
      assert.match(await page.locator('#dayTradeList').innerText(), /開盤後確認券商/);
      let lastPng;
      for (const [id, watermark] of [['generateDayTradeImageButton', false], ['generateDayTradeWatermarkImageButton', true]]) {
        await page.locator('#' + id).click();
        await page.waitForFunction(() => {
          const image = document.getElementById('imagePreviewImg');
          return image?.complete && image.naturalWidth === 1284 &&
            !!document.getElementById('imageDownloadLink').download;
        }, null, {timeout: 15_000});
        const pending = page.waitForEvent('download');
        await page.locator('#imageDownloadLink').click();
        const downloaded = await pending;
        const png = await fs.readFile(await downloaded.path());
        assert.equal(png.readUInt32BE(0), 0x89504e47);
        assert.equal(png.readUInt32BE(16), 1284);
        if (watermark) {
          assert.equal(png.equals(lastPng), false);
          assert.match(await page.locator('#imageDownloadLink').getAttribute('download'), /浮水印/);
        }
        lastPng = png;
        const before = await page.evaluate(() => window.nextdayShares.length);
        await page.locator('#imageShareButton').click();
        await page.waitForFunction(before => window.nextdayShares.length === before + 1, before);
        const [file] = await page.evaluate(() => window.nextdayShares.at(-1));
        assert.equal(file.type, 'image/jpeg');
        assert.ok(file.size > 1000);
        await page.locator('.image-modal-close').click();
      }
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({date: release.date, stocks: official.scan.total,
      candidates: officialCandidates, insufficientHistory: official.scan.insufficientHistory,
      certificate: release.contentSha256, browser: 'Chromium', origin}));
  } finally {
    await browser?.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
