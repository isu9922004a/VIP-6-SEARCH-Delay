'use strict';

function missingEvidence({market, index, history}, expected) {
  if (market?.tradeDateIso !== expected || market.marketCoverageReady !== true ||
      !/^[a-f0-9]{64}$/.test(market.contentSha256 ?? '')) return 'completed market snapshot';
  if (index?.closeDate !== expected || index.completed !== true) return 'completed index';
  if (history?.verified !== true || history.date !== expected ||
      history.snapshotContentSha256 !== market.contentSha256) return 'matching official stock history';
  return null;
}

module.exports = {missingEvidence};
if (require.main === module) run();
async function run() {
  try {
    const fs = require('node:fs');
    const read = path => JSON.parse(fs.readFileSync(path, 'utf8'));
    const market = read('data/market/latest.json');
    const index = read('data/index/TAIEX.json');
    const history = read('data/research/manifest.json');
    const {latestSession} = require('../main-force-lifeline-core-v97.js');
    const {scannerCalendar} = await import('../calendar-coverage.mjs');
    const now = new Date();
    const expected = latestSession(scannerCalendar(index.tradingCalendar,now),now);
    const missing = missingEvidence({market, index, history}, expected);
    if (missing) {
      console.log('Waiting for ' + missing + ' for ' + expected + '; previous archive preserved.');
      process.exitCode = 2;
    } else {
      console.log('Same-session local data ready: ' + expected + '. Publisher will verify exchange eligibility and archive.');
    }
  } catch (error) {
    console.error('Cannot check daytrade publication readiness:', error.message);
    process.exitCode = 1;
  }
}
