'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const scanner = require('../main-force-lifeline-scanner-v97.js');

const root = path.resolve(__dirname, '..');
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

async function main(output) {
  assert.ok(output, 'Provide an output file for the strategy archive');
  const market = require('../data/market/latest.json');
  const index = require('../data/index/TAIEX.json');
  const liquidity = require('../lifeline-liquidity-v97.json');
  const manifestBytes = await fs.readFile(path.join(root, 'data/research/manifest.json'));
  const manifest = JSON.parse(manifestBytes);
  assert.equal(index.closeDate, market.tradeDateIso);
  assert.equal(liquidity.verified, true);
  assert.equal(liquidity.date, market.tradeDateIso);
  assert.equal(liquidity.snapshotContentSha256, market.contentSha256);
  const {scannerCalendar}=await import('../calendar-coverage.mjs');
  const now=new Date();
  const result = await scanner.scan({
    market, manifest, calendar: scannerCalendar(index.tradingCalendar,now), liquidity, now,
    loadReport: async item => {
      const bytes = await fs.readFile(path.join(root, 'data/research', item.path));
      assert.equal(digest(bytes), item.sha256, item.code);
      return JSON.parse(bytes);
    }
  });
  assert.equal(result.completed, true);
  assert.equal(result.counts.parsed, manifest.universe);
  assert.equal(result.counts.serviceFailed, 0);
  const row = ({code, name, close, score, grade, distancePct}) =>
    ({code, name, close, score, grade, distancePct});
  const top8 = result.top8.map(row);
  const candidates = result.newborn.filter(r=>r.formalCandidate)
    .sort((a,b)=>b.score-a.score||a.distancePct-b.distancePct||a.code.localeCompare(b.code)).map(row);
  assert.equal(candidates.length,result.counts.formal);
  assert.deepEqual(candidates.slice(0,8),top8);
  const archive = {
    schema: 'MAIN_FORCE_LIFELINE_RANK_ARCHIVE_V1',
    strategy: result.strategy,
    date: result.date,
    snapshotHash: market.contentSha256,
    historyManifestHash: digest(manifestBytes),
    total: result.counts.total,
    formal: result.counts.formal,
    unavailable: result.counts.insufficient,
    complete: result.fullMarketCertified,
    candidates,
    top8
  };
  await fs.mkdir(path.dirname(output), {recursive: true});
  await fs.writeFile(output, JSON.stringify(archive) + '\n');
  console.log(JSON.stringify(archive));
}

main(process.argv[2]).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
