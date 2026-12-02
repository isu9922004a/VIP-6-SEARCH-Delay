import {readFile, writeFile, mkdir, rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import lifecycle from '../strategy-low-base-lifecycle-v929.js';
import {normalizeNextDayArchive, makeNextDayHistoryLoader} from '../nextday-daytrade-archive-v1.mjs';
import {buildNextDayEligibility, officialEligibilityUrls} from '../nextday-daytrade-eligibility-v1.mjs';
import {scanNextDay} from '../nextday-daytrade-scan-v1.mjs';
import {RULE_VERSION} from '../nextday-daytrade-v1.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
const readText = path => readFile(path, 'utf8');
const readJson = async path => JSON.parse(await readText(path));
const archive = await readJson('data/market/latest.json');
const date = archive.tradeDateIso;
const [manifest, exclusions, liquidity] = await Promise.all([
  readJson('data/research/manifest.json'),
  readJson('data/market/exclusions/' + date + '.json'),
  readJson('lifeline-liquidity-v97.json'),
]);
const quotes = await normalizeNextDayArchive({
  archive, date, liquidity, verifyArchive: async (...args) => Boolean(await lifecycle.verifyArchive(...args)),
});
async function fetchOfficial(market, url) {
  const failures = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(30_000)});
      if (!response.ok) throw Error('HTTP ' + response.status);
      return await response.text();
    } catch (error) {
      failures.push(error.cause?.code || error.message);
    }
    await new Promise(resolve => setTimeout(resolve, 2000 * (attempt + 1)));
  }
  throw Error(market + ' 官方資格：' + failures.join('、'));
}

const urls = officialEligibilityUrls(date);
// Offline replay accepts unmodified inputs downloaded from the Actions artifact.
const replay = process.argv[2];
const sources = {};
const receipts = {TWSE: null, TPEX: null};
await Promise.all(Object.entries(urls).map(async ([market, url]) => {
  const text = replay ? await readText(resolve(replay, market.toLowerCase() + '.txt')) : await fetchOfficial(market, url);
  sources[market] = JSON.parse(text);
  receipts[market] = {url, sha256: digest(text)};
}));
const eligibility = buildNextDayEligibility({date, quotes, exclusions, sources});
const loadVerifiedBars = makeNextDayHistoryLoader({manifest, archive, date, readText, digest});
const scan = await scanNextDay({date, quotes, loadVerifiedBars, eligibility: eligibility.membership});
const summary = {
  date, market: scan.total, processed: scan.done, unavailable: scan.unavailable,
  insufficientHistory: scan.insufficientHistory, candidates: scan.candidates.map(row => row.code),
  eligibility: eligibility.counts,
};
console.log(JSON.stringify(summary));
if (!scan.complete) {
  console.error(JSON.stringify(scan.auditRows.filter(row => row.status === 'INSUFFICIENT_DATA').slice(0, 30)));
  throw Error('全市場仍有無法確認的來源，保留既有封存');
}

const turnoverSources = Object.fromEntries(quotes.filter(q => q.turnoverSource)
  .map(q => [q.market, q.turnoverSource]));
const turnoverEvidence = Object.keys(turnoverSources).length ? {turnoverSources} : {};
const data = {marketSha256: archive.contentSha256, sources: receipts, ...turnoverEvidence, eligibility: eligibility.counts, scan};
const raw = JSON.stringify(data) + '\n';
const contentSha256 = digest(raw);
const directory = 'data/nextday-daytrade';
const relative = directory + '/archive/' + date + '-' + contentSha256 + '.json';
const latest = {date, rules: RULE_VERSION, path: relative, contentSha256, marketSha256: archive.contentSha256};
await mkdir(directory + '/archive', {recursive: true});
await writeFile(relative, raw);
await writeFile(directory + '/latest.tmp', JSON.stringify(latest) + '\n');
await rename(directory + '/latest.tmp', directory + '/latest.json');
