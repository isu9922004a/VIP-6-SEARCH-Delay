import * as lifecycleModule from './strategy-low-base-lifecycle-v929.js';
import {readNextDayResult} from './nextday-daytrade-result-v1.mjs';

export async function loadNextDayRank(date, readText, {includeFunnel=false,readResult=readNextDayResult}={}) {
  const [market, release] = await Promise.all(
    ['data/market/latest.json', 'data/nextday-daytrade/latest.json'].map(async path => JSON.parse(await readText(path)))
  );
  if (market.tradeDateIso !== date) throw Error('隔日當沖行情日期不符');
  const scan = await readResult({market, release, verifyMarket: (s,d)=>(lifecycleModule.default || globalThis.ShitouLowBaseLifecycleV929).verifyCurrentArchive(s,d,{readText}), readText});
  if (!scan.complete) throw Error('隔日當沖尚未完成全市場核對');
  const quotes = new Map(market.rows.map(q => [q.code, q]));
  const rows = scan.candidates.map(row => {
    const close = quotes.get(row.code)?.close;
    if (!Number.isFinite(close) || close <= 0) throw Error('候選股收盤價尚未核驗');
    return {code: row.code, name: row.name, date, close};
  });
  let funnel={};
  if(includeFunnel){
    const {longArchiveFunnel}=await import('./stock-selection-funnel-v940.mjs');
    const reasons=Object.create(null);
    for(const row of scan.auditRows)if(row.status!=='CANDIDATE'&&row.reason)reasons[row.reason]=(reasons[row.reason]||0)+1;
    funnel={funnelStats:{universe:scan.total,...longArchiveFunnel(scan),qualified:rows.length,reasons}};
  }
  return {...funnel,date, snapshotHash: market.contentSha256, sourceDigest: scan.contentSha256,
    total: scan.total, planned: scan.total, scanned: scan.done, deferred: 0, complete: true,
    unavailable: scan.unavailable, formal: rows.length, rows, observations: [], top8: rows.slice(0, 8),
    watchlist: scan.observations,
    coverage: {data: scan.unavailable, failed: 0, pending: 0, deferred: 0, unparsed: 0,
      insufficientHistory: scan.insufficientHistory, fullDataReady: true}};
}
