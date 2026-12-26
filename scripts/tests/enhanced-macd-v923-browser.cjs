'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { date, replay } = require('../fixtures/enhanced-macd-v923.cjs');

const root = path.resolve(__dirname, '../..');
const out = path.resolve(process.argv[2] || '/tmp/enhanced-macd-v923');
const origin = 'https://v923.test';
const sample = replay();
// Explicit synthetic browser fixture. Do not use this data for real-session acceptance.
const hash='a'.repeat(64);sample.artifact.snapshotHash=hash;
const marketFixture={tradeDateIso:date,contentSha256:hash,marketCoverageReady:true,counts:{totalRows:sample.snapshot.rows.length},rows:sample.snapshot.rows.map(q=>({...q,volume:3000000,volumeUnit:'shares',officialTradeValue:300000000,tradeValueSource:'OFFICIAL_REPORTED'}))};
const manifestText=JSON.stringify({verified:true,date,snapshotContentSha256:hash,universe:marketFixture.rows.length});
const liquidityBase=require('../fixtures/liquidity-v957-ui.cjs').makeLiquidityFixture(marketFixture,manifestText,{priorLots:2000});
// Explicit synthetic V9.58 decisions for the UI contract. Production decisions
// are computed from independently verified OHLCV, never from these fixtures.
const reviewPolicy='POSTCLOSE_BREAKOUT_REVIEW_V958';
function liquidityWithReview(overrides={}){
  const {contentSha256,...payload}=liquidityBase;
  const records=Object.fromEntries(Object.entries(payload.records).map(([code,r])=>[code,{
    ...r,...(r.swing.pass?{breakoutReviewV958:{
      status:overrides[code]||'CLEAR',policy:reviewPolicy,
      reasons:overrides[code]==='WAIT'?['synthetic breakout failure']:overrides[code]==='DATA'?['synthetic review pending']:[],warnings:[]
    }}:{})
  }]));
  const next={...payload,breakoutReviewPolicy:reviewPolicy,records};
  return {...next,contentSha256:require('node:crypto').createHash('sha256').update(JSON.stringify(next)).digest('hex')};
}
let liquidity=liquidityWithReview();
const errors = [];

async function main() {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    headless: true, args: ['--no-sandbox'] });
  try {
    const phone = { width: 390, height: 844 };
    const context = await browser.newContext({ viewport: phone, isMobile: true, hasTouch: true, acceptDownloads: true,
      permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.setFixedTime(new Date(date + 'T11:00:00Z'));
    let inputs = sample.artifact;
    let releaseInputs;
    let delayInput = false;
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      const reply = data => route.fulfill({ json: data });
      if (url.origin === origin) {
        const hash = sample.artifact.snapshotHash;
        if (url.pathname === '/data/market/latest.json') {
          return reply(marketFixture);
        }
        if (url.pathname === '/data/enhanced-macd/latest.json') {
          if (delayInput) await new Promise(resolve => { releaseInputs = resolve; });
          return reply(inputs);
        }
        if (url.pathname === '/data/research/manifest.json') {
          return route.fulfill({contentType:'application/json',body:manifestText});
        }
        if(url.pathname==='/data/strategy-liquidity/latest.json')return reply(liquidity);
        if (url.pathname === '/data/market/research-calendar.json') {
          return reply({verified: true, sourceSnapshotHash: hash, dates: sample.artifact.sessions});
        }
        if (url.pathname === '/lifeline-liquidity-v97.json') {
          return reply({verified: true, date, snapshotContentSha256: hash});
        }
        if (['/data/market/scan-exclusions.json', '/data/market/company-capital.json'].includes(url.pathname)) {
          throw Error('Published MACD scan must not request legacy data: '+url.pathname);
        }
        const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
          return route.fulfill({ status: 404 });
        }
        const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
          '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8' };
        return route.fulfill({ contentType: mime[path.extname(file)], path: file });
      }
      return route.abort();
    });
    await page.goto(origin, { waitUntil: 'load' });
    for (const [key, id] of [
      ['momentum', 'momentumScanButton'], ['daytrade', 'dayTradeScanButton'], ['strong', 'strongStockScanButton'],
      ['mainforce', 'mainForceLifelineRun'], ['lowbase', 'lowBaseRun'], ['macdplus', 'macdPlusScanButton']
    ]) {
      await page.locator('[data-mdock="strategies"]').click();
      await page.locator('[data-msheet-filter="' + key + '"]').click();
      await page.locator('#' + id).waitFor({state: 'visible'});
    }
    assert.equal(await page.locator('#structureMode, #structurePrewatchImage').count(), 0);
    const run = page.locator('#macdPlusScanButton');

    async function scan() {
      await run.click();
      await page.waitForFunction(() => !document.getElementById('macdPlusScanButton').disabled);
      return page.evaluate(() => {
        const report = ShitouMacdPlusUiV1.getLastReport();
        return report && { qualified: report.totalQualified, top8: report.top.length,
          complete: report.complete, aborted: report.aborted === true };
      });
    }

    const positive = await scan();
    assert.deepEqual(positive, { qualified: 9, top8: 8, complete: true, aborted: false });
    assert.match(await page.locator('#macdPlusProgressText').innerText(), /符合 9 檔｜顯示 Top 8/);
    assert.match(await page.locator('#macdPlusList strong').first().innerText(), /1200 測試普通股/);
    await page.locator('#macdPlusShortcut summary').filter({hasText:'查看入選條件'}).click();
    assert.match(await page.locator('#macdPlusShortcut').innerText(), /供解讀與排名/);
    for (const width of [360, 390, 428, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    await page.setViewportSize(phone);
    await page.screenshot({ path: path.join(out, 'mobile-scan.png'), fullPage: true });

    await page.locator('#macdPlusImageButton').click();
    await page.waitForFunction(() => document.getElementById('imagePreviewModal').classList.contains('show') &&
      document.getElementById('imagePreviewImg').naturalWidth === 1284);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#imageDownloadLink').click()]);
    assert.equal(download.suggestedFilename(), '強化MACD+_' + date + '_Top8.png');
    await download.saveAs(path.join(out, 'top-8.png'));
    const png = fs.readFileSync(path.join(out, 'top-8.png'));
    assert.equal(png.subarray(1, 4).toString(), 'PNG');
    assert.equal(png.readUInt32BE(16), 1284);
    assert.equal(png.readUInt32BE(20), 2580);
    await page.locator('.image-modal-close').click();
    await page.locator('#macdPlusCopyButton').click();
    await page.waitForFunction(() => document.getElementById('macdPlusMessage').textContent.includes('已複製'));
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(copied, /1200 測試普通股/);
    assert.ok(copied.includes(date));

    // Existing formula's nine candidates must remain nine with a CLEAR receipt.
    // A WAIT decision is parked, and a legacy receipt must fail closed, not
    // silently make unverified stocks formal candidates.
    const parkedCode=sample.artifact.result.qualified[0].code;
    liquidity=liquidityWithReview({[parkedCode]:'WAIT'});
    assert.deepEqual(await scan(), {qualified:8, top8:8, complete:true, aborted:false});
    assert.match(await page.locator('#macdPlusList').innerText(), /等待確認（不列正式候選）/);
    assert.match(await page.locator('#macdPlusList').innerText(), /synthetic breakout failure/);
    assert.equal(await page.evaluate(code=>ShitouMacdPlusUiV1.getLastReport().all.some(row=>row.code===code),parkedCode),false);
    liquidity=liquidityBase;
    assert.deepEqual(await scan(), {qualified:0,top8:0,complete:false,aborted:false});
    liquidity=liquidityWithReview();

    const complete = inputs;
    inputs = { ...complete, result: { ...complete.result, complete: false, errors: ['官方資料缺日'] } };
    assert.equal(await scan(), null);
    assert.match(await page.locator('#macdPlusError').innerText(), /尚未一致/);
    assert.equal(await page.locator('#macdPlusResult').isVisible(), false);
    await page.screenshot({ path: path.join(out, 'mobile-unverified.png') });
    inputs = { ...complete, result: { ...complete.result, qualified: [], top8: [] } };
    assert.deepEqual(await scan(), { qualified: 0, top8: 0, complete: true, aborted: false });
    assert.match(await page.locator('#macdPlusList').innerText(), /沒有同時符合/);
    inputs = { ...complete, snapshotHash: 'stale' };
    assert.equal(await scan(), null);
    assert.match(await page.locator('#macdPlusError').innerText(), /尚未一致/);

    delayInput = true;
    const pendingRequest = page.waitForRequest(request => request.url().includes('/data/enhanced-macd/latest.json'));
    await run.click();
    await pendingRequest;
    const stop = page.locator('#macdPlusStopButton');
    assert.equal(await stop.isEnabled(), true);
    await stop.click();
    releaseInputs();
    await page.waitForFunction(() => !document.getElementById('macdPlusScanButton').disabled);
    assert.equal(await page.evaluate(() => ShitouMacdPlusUiV1.getLastReport()?.aborted), true);
    assert.match(await page.locator('#macdPlusList').innerText(), /尚未完整核對/);
    await page.locator('#macdPlusImageButton').click();
    assert.match(await page.locator('#macdPlusMessage').innerText(), /暫不產生/);
    assert.deepEqual(errors, []);
    const evidence = { synthetic: true, date, positive, widths: [360, 390, 428, 1440],
      navigation: 6, progress: true, stop: true, top8Png: '1284x2580', clipboard: true, errors };
    fs.writeFileSync(path.join(out, 'browser-results.json'), JSON.stringify(evidence, null, 2));
    console.log(JSON.stringify(evidence));
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
