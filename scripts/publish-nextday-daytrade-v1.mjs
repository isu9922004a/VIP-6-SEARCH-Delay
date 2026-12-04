import {readFile, writeFile, mkdir, rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import lifecycle from '../strategy-low-base-lifecycle-v929.js';
import officialTurnover from './update-lifeline-liquidity-v97.cjs';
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
const verifyArchive = async (...args) => Boolean(await lifecycle.verifyArchive(...args));
let quotes = await normalizeNextDayArchive({archive, date, liquidity, verifyArchive});
const priceFields = ['open', 'high', 'low', 'close'];
const turnoverUrl = market => market === 'TWSE'
  ? 'https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date=' + date.replaceAll('-', '') + '&type=ALLBUT0999'
  : 'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=' + date.replaceAll('-', '/') + '&type=EW&response=json';
async function fetchOfficial(market, url, kind = '官方資格') {
  const failures = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30_000)});
      if (!response.ok) throw Error('HTTP ' + response.status);
      return await response.text();
    } catch (error) {
      failures.push(error.cause?.code || error.message);
    }
    await new Promise(resolve => setTimeout(resolve, 2000 * (attempt + 1)));
  }
  throw Error(market + ' ' + kind + '：' + failures.join('、'));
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
// Day-trade eligibility is independently verified above. Date-matched official
// quantity and value do not need to wait for the unrelated ISIN master refresh.
// Preserve the existing same-day, price-match, hash and full-scan checks.
const marketsMissingTurnover = new Set(quotes.filter(q => {
  const status = eligibility.membership.get(q.code);
  return status?.eligible === true && status?.restricted === false &&
    (!Number.isFinite(q.volume) || !Number.isFinite(q.tradeValue));
}).map(q => q.market));
if (marketsMissingTurnover.size) {
  const current = await Promise.all([...marketsMissingTurnover].map(async market =>
    officialTurnover.parse(await fetchOfficial(market, turnoverUrl(market), '官方量額'), market, date)));
  const legacyIsCurrent = liquidity?.schema === 'LIFELINE_OFFICIAL_TURNOVER_V97' &&
    liquidity.verified === true && liquidity.date === date &&
    liquidity.snapshotContentSha256 === archive.contentSha256;
  const fallback = {
    schema: 'LIFELINE_OFFICIAL_TURNOVER_V97',
    verified: true, date, snapshotContentSha256: archive.contentSha256,
    sources: [
      ...(legacyIsCurrent && Array.isArray(liquidity.sources)
        ? liquidity.sources.filter(source => !marketsMissingTurnover.has(source?.market)) : []),
      ...current.map(x => x.source),
    ],
    records: Object.assign({}, legacyIsCurrent ? liquidity.records : null, ...current.map(x => x.records)),
  };
  quotes = await normalizeNextDayArchive({archive, date, liquidity: fallback, verifyArchive});
}
const loadArchivedBars = makeNextDayHistoryLoader({manifest, archive, date, readText, digest});
const volumeRevisions = [];
const freshByMarket = new Map();
async function loadVerifiedBars(q, signal) {
  const h = await loadArchivedBars(q, signal);
  const last = h.bars.at(-1);
  // Change only a same-session volume revision. The immutable report is
  // checksum-verified first. Price mismatches are never repaired here.
  if (q.turnoverSource?.url !== turnoverUrl(q.market) || last.volume === q.volume ||
      !priceFields.every(k => last[k] === q[k])) return h;
  if (!freshByMarket.has(q.market)) {
    freshByMarket.set(q.market, fetchOfficial(q.market, turnoverUrl(q.market), '官方量額複核')
      .then(text => officialTurnover.parse(text, q.market, date)).catch(() => null));
  }
  const fresh = await freshByMarket.get(q.market);
  const fact = fresh?.records?.[q.code];
  if (!fact || fact.date !== date || fact.volume !== q.volume || fact.tradeValue !== q.tradeValue ||
      !priceFields.every(k => fact[k] === q[k])) return h;
  volumeRevisions.push({code: q.code, market: q.market, date, archivedVolume: last.volume,
    confirmedVolume: q.volume, confirmedTradeValue: q.tradeValue,
    archivedReportSha256: manifest.stocks[q.code].sha256,
    publishedTurnoverSha256: q.turnoverSource.sha256, recheckedTurnoverSha256: fresh.source.sha256});
  return {...h, bars: [...h.bars.slice(0, -1), {...last, volume: q.volume}]};
}
const scan = await scanNextDay({date, quotes, loadVerifiedBars, eligibility: eligibility.membership});
const summary = {
  date, market: scan.total, processed: scan.done, unavailable: scan.unavailable,
  volumeRevisions: volumeRevisions.map(row => row.code),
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
const data = {marketSha256: archive.contentSha256, sources: receipts, ...turnoverEvidence, ...(volumeRevisions.length ? {volumeRevisions} : {}), eligibility: eligibility.counts, scan};
const raw = JSON.stringify(data) + '\n';
const contentSha256 = digest(raw);
const directory = 'data/nextday-daytrade';
const relative = directory + '/archive/' + date + '-' + contentSha256 + '.json';
const latest = {date, rules: RULE_VERSION, path: relative, contentSha256, marketSha256: archive.contentSha256};
await mkdir(directory + '/archive', {recursive: true});
await writeFile(relative, raw);
await writeFile(directory + '/latest.tmp', JSON.stringify(latest) + '\n');
await rename(directory + '/latest.tmp', directory + '/latest.json');
