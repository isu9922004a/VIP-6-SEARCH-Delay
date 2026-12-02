'use strict';

const assert = require('node:assert/strict');
const {readFile} = require('node:fs/promises');
const path = require('node:path');
const {chromium} = require('playwright-core');
const release = require('../../version-v50.js');

const site = new URL('https://isu9922004a.github.io/VIP-6-SEARCH-Delay/');
const stock = 'https://shitou-stock-analysis-v932.d318426.workers.dev';
const market = 'https://shitou-market-analysis-v932.d318426.workers.dev';

async function main() {
  const html = await readFile('index.html');
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN || '/usr/bin/chromium'});
  try {
    const page = await browser.newPage({viewport: {width: 428, height: 926}, isMobile: true, hasTouch: true});
    const candidateAssetErrors = [];
    if (process.env.VERIFY_LIVE_WORKERS !== '1') {
      // Keep the real Pages origin and live JSON/Worker requests for CORS and
      // quote verification, but serve ALL candidate HTML/JS/CSS from checkout.
      // Otherwise the new index can silently run old published scripts.
      await page.route(url => url.origin === site.origin && url.pathname.startsWith(site.pathname) &&
        (url.pathname === site.pathname || /\.(?:html|m?js|css)$/i.test(url.pathname)),
        async route => {
          const url = new URL(route.request().url());
          const relative = decodeURIComponent(url.pathname.slice(site.pathname.length)) || 'index.html';
          const local = path.resolve(relative);
          if (!local.startsWith(path.resolve('.') + path.sep)) return route.fulfill({status: 403, body: 'Invalid candidate asset path'});
          const contentType = relative.endsWith('.css') ? 'text/css; charset=utf-8' :
            relative.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8';
          try { await route.fulfill({contentType, body: relative === 'index.html' ? html : await readFile(local)}); }
          catch (error) {
            candidateAssetErrors.push({file: relative, reason: String(error.message || error)});
            await route.fulfill({status: 404, body: 'Candidate asset unavailable'});
          }
        });
    }
    const entry = new URL(site);
    entry.searchParams.set('workerRollout', String(Date.now()));
    assert.ok((await page.goto(entry.href, {waitUntil: 'load', timeout: 45000})).ok());
    await page.waitForFunction(() => typeof ShitouReleaseV50 !== 'undefined' && typeof isCompleteFullAnalysisV40 === 'function');
    assert.deepEqual(await page.evaluate(() => ({version: ShitouReleaseV50.displayCode, stock: API_BASE_URL, market: MARKET_API_BASE_URL})),
      {version: release.displayCode, stock, market});
    const evidence = await page.evaluate(async () => {
      async function read(url) {
        const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(45000)});
        if (!response.ok) throw Error(`${url} returned HTTP ${response.status}`);
        const data = await response.json();
        if (data.error) throw Error(`${url} returned ${data.error}`);
        return {data, compute: response.headers.get('X-Shitou-Compute')};
      }
      const [official, {data: snapshot}] = await Promise.all([
        read('./data/market/latest.json').then(x => x.data),
        read(MARKET_API_BASE_URL + '/?market=ALL_STOCKS')
      ]);
      const quotes = new Map(snapshot.rows.map(row => [String(row.code), row]));
      const fields = ['market', 'quoteDate', 'open', 'high', 'low', 'close', 'volume', 'tradeValue', 'industryCode', 'volumeSource', 'volumeScope', 'tradeValueScope'];
      const differences = [];
      const dateKey = day => String(day).replaceAll('-', '');
      const fieldValue = (row, key) => key === 'quoteDate' ? dateKey(row?.[key]) :
        key === 'market' ? String(row?.[key] || '').toUpperCase() : row?.[key];
      for (const row of official.rows) {
        const other = quotes.get(String(row.code));
        const mismatch = fields.filter(key => fieldValue(row, key) !== fieldValue(other, key));
        if (mismatch.length) differences.push({code: row.code, fields: mismatch});
      }
      const completedDate = dateKey(official.tradeDateIso);
      const today = dateKey(new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Taipei'}).format(new Date()));
      const analyses = [];
      for (const code of ['2330', '5347']) {
        for (const profile of ['CORE', 'FULL']) {
          const proxy = MARKET_API_BASE_URL + '/?market=DEEP_SCAN&codes=' + code + '&profile=' + profile;
          const direct = API_BASE_URL + '/?stock=' + code + (profile === 'CORE' ? '&mode=SCAN_LITE&profile=CORE' : '');
          const [p, d] = await Promise.all([read(proxy), read(direct)]);
          const row = p.data.results?.[0];
          if (row?.ok !== true) throw Error(`Proxy ${code} ${profile} reported ${row?.error || 'an invalid response'}`);
          const quote = quotes.get(code);
          const valid = data => {
            const closeDate = dateKey(data.closeDate);
            if (String(data.stock || data.code) !== code || !Array.isArray(data.dailySeries) ||
                (profile === 'CORE' ? data.scanLiteProfile?.profile !== 'CORE' : !isCompleteFullAnalysisV40(data, code)) ||
                dateKey(data.dailySeries.at(-1)?.date) !== closeDate) return false;
            if (closeDate === completedDate) return true;
            // Direct analysis can advance to today's bar before the evening market
            // archive completes. It must still include the latest archived close.
            const archived = data.dailySeries.find(bar => dateKey(bar.date) === completedDate);
            return closeDate === today && closeDate > completedDate && !!archived &&
              Number.isFinite(quote?.close) && Math.abs(archived.close - quote.close) <= 0.011 &&
              data.dailySeries.filter(bar => dateKey(bar.date) > completedDate).length === 1;
          };
          const bars = data => data.dailySeries.map(x => [dateKey(x.date), x.open, x.high, x.low, x.close, x.volume]);
          analyses.push({code, profile, date: d.data.closeDate, compute: d.compute,
            valid: valid(row.data) && valid(d.data) && d.data.dailySeries.length > 0,
            sameBars: JSON.stringify(bars(row.data)) === JSON.stringify(bars(d.data))});
        }
      }
      return {tradeDate: official.tradeDateIso, marketDate: snapshot.meta?.completedTradeDate, officialHash: official.contentSha256,
        workerHash: snapshot.meta?.snapshotContentSha256, officialRows: official.rows.length, workerRows: snapshot.rows.length,
        uniqueWorkerRows: quotes.size, coverage: snapshot.meta?.marketCoverageReady,
        differingRows: differences.length, differences: differences.slice(0, 20), analyses};
    });
    assert.deepEqual(candidateAssetErrors, [], 'candidate frontend assets must not fall back to production');
    console.log('WORKER_ROLLOUT_EVIDENCE=' + JSON.stringify(evidence));
    assert.equal(evidence.marketDate, evidence.tradeDate.replaceAll('-', ''));
    assert.match(evidence.officialHash, /^[a-f0-9]{64}$/);
    assert.equal(evidence.workerHash, evidence.officialHash);
    assert.ok(evidence.officialRows > 0 && evidence.coverage === true);
    assert.equal(evidence.workerRows, evidence.officialRows);
    assert.equal(evidence.uniqueWorkerRows, evidence.workerRows);
    assert.equal(evidence.differingRows, 0, JSON.stringify(evidence.differences));
    assert.equal(evidence.analyses.length, 4);
    for (const result of evidence.analyses) {
      assert.equal(result.valid, true, `${result.code} ${result.profile} identity, date and fields`);
      assert.equal(result.sameBars, true, `${result.code} ${result.profile} proxy and direct daily history`);
      assert.equal(result.compute, 'sqlite-durable-object');
    }
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
