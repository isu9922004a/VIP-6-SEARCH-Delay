import * as lifecycleModule from './strategy-low-base-lifecycle-v929.js';
import {readNextDayResult} from './nextday-daytrade-result-v1.mjs';

export async function loadNextDayRank(date, readText) {
  const [market, release] = await Promise.all(
    ['data/market/latest.json', 'data/nextday-daytrade/latest.json'].map(async path => JSON.parse(await readText(path)))
  );
  if (market.tradeDateIso !== date) throw Error('隔日當沖行情日期不符');
  const scan = await readNextDayResult({market, release, verifyMarket: (lifecycleModule.default || globalThis.ShitouLowBaseLifecycleV929).verifyArchive, readText});
  if (!scan.complete) throw Error('隔日當沖尚未完成全市場核對');
  const quotes = new Map(market.rows.map(q => [q.code, q]));
  const rows = scan.candidates.map(row => {
    const close = quotes.get(row.code)?.close;
    if (!Number.isFinite(close) || close <= 0) throw Error('候選股收盤價尚未核驗');
    return {code: row.code, name: row.name, date, close};
  });
  return {date, snapshotHash: market.contentSha256, sourceDigest: scan.contentSha256,
    total: scan.total, planned: scan.total, scanned: scan.done, deferred: 0, complete: true,
    unavailable: scan.unavailable, formal: rows.length, rows, observations: [], top8: rows.slice(0, 8),
    watchlist: scan.observations,
    coverage: {data: scan.unavailable, failed: 0, pending: 0, deferred: 0, unparsed: 0,
      insufficientHistory: scan.insufficientHistory, fullDataReady: true}};
}
