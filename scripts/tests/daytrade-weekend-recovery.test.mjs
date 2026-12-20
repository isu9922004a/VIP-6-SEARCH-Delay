import {verifyCurrentArchive} from '../../verified-current-daytrade-market.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import lifecycle from '../../strategy-low-base-lifecycle-v929.js';
import {readNextDayResult} from '../../nextday-daytrade-result-v1.mjs';
import {readNextDayShort} from '../../nextday-short-v940.mjs';
const unmarshal=f=>JSON.parse(readFileSync(new URL('../fixtures/'+f,import.meta.url)));
const same=unmarshal('official-market-20261218-daytrade-original.json');
// The official revised TWSE/TPEx 12/18 close, captured 12/20. Source exact
// Git blob cda5294d8559da03641c60c0f2ccf299e36062d6, data/market/latest.json.
const recovered=unmarshal('official-market-20261218-weekend-recovery.json');
const date='2026-12-18', now=new Date('2026-12-20T17:00:00+08:00');
const context={
 'data/index/TAIEX.json':{completed:true,closeDate:date,tradingCalendar:{verified:true,coverageYear:2026,source:'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule',dates:['2026-12-17',date,'2026-12-21']}},
 'data/market/research-calendar.json':{verified:true,schema:'TW_RESEARCH_SESSIONS_V1',source:'https://www.twse.com.tw/exchangeReport/FMTQIK',sourceSnapshotDate:date,sourceSnapshotHash:recovered.contentSha256,dates:['2026-12-17',date]},
 'data/research/manifest.json':{verified:true,date,snapshotContentSha256:recovered.contentSha256,universe:recovered.rows.length}
};
const reader=(values=context)=>async name=>JSON.stringify(values[name]);
test('ordinary same-day market and historical replay retain the existing strict validation',async()=>{
 const readText=async()=>{throw Error('same-day verifier unexpectedly read supplemental data');};
 assert.equal((await lifecycle.verifyArchive(same,date)).fingerprint,same.contentSha256);
 assert.equal((await verifyCurrentArchive(same,date,{now,readText})).fingerprint,same.contentSha256);
 await assert.rejects(lifecycle.verifyArchive(recovered,date),/不是指定日盤後封存/);
});
test('actual 12/20 official recovery admits exactly the last completed 12/18 session',async()=>{
 assert.match(recovered.generatedAt,/^2026-12-20T/);
 const proof=await verifyCurrentArchive(recovered,date,{now,readText:reader()});
 assert.equal(proof.fingerprint,recovered.contentSha256);
 assert.equal(proof.map.size,recovered.rows.length);
});
test('cross-day verification rejects missing evidence, index/calendar/history mismatch, and wrong window',async()=>{
 await assert.rejects(verifyCurrentArchive(recovered,date,{now}),/跨日補抓/);
 for(const change of [
  x=>delete x['data/market/research-calendar.json'],
  x=>x['data/index/TAIEX.json'].completed=false,
  x=>x['data/index/TAIEX.json'].closeDate='2026-12-17',
  x=>x['data/index/TAIEX.json'].tradingCalendar.verified=false,
  x=>x['data/index/TAIEX.json'].tradingCalendar.source='https://example.com/calendar',
  x=>x['data/market/research-calendar.json'].source='https://example.com/calendar',
  x=>x['data/index/TAIEX.json'].tradingCalendar.dates.push('2026-12-19'),
  x=>x['data/market/research-calendar.json'].sourceSnapshotHash='f'.repeat(64),
  x=>x['data/research/manifest.json'].snapshotContentSha256='f'.repeat(64),
  x=>x['data/research/manifest.json'].date='2026-12-17',
  x=>x['data/research/manifest.json'].universe--,
 ]){const x=structuredClone(context);change(x);
  await assert.rejects(verifyCurrentArchive(recovered,date,{now,readText:reader(x)}),/跨日補抓/);
 }
 for(const time of ['2026-12-20T15:00:00+08:00','2026-12-21T16:00:00+08:00'])
  await assert.rejects(verifyCurrentArchive(recovered,date,{now:new Date(time),readText:reader()}),/跨日補抓/);
});
test('wrong official host/status/receipt session or a tampered quote digest do not authorize backfill',async()=>{
 for(const change of [
  x=>x.sourceMeta.twseQuotes.finalUrl='https://example.com/v1/exchangeReport/STOCK_DAY_ALL',
  x=>x.sourceMeta.tpexQuotes.status=500,
  x=>x.sourceMeta.tpexQuotes.finalDate='20261217',
  x=>x.sourceMeta.tpexQuotes.finalUrl='https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=2026%2F12%2F17',
  x=>x.rows[0].volume++,
  x=>x.rows[0].quoteDate='20261217',
  x=>x.counts.twseRows--,
  x=>x.rows[1].code=x.rows[0].code,
 ]){const x=structuredClone(recovered);change(x);
  await assert.rejects(verifyCurrentArchive(x,date,{now,readText:reader()}),/跨日補抓|指紋不一致|封存/);
 }
 await assert.rejects(verifyCurrentArchive(recovered,'2026-12-17',{now,readText:reader()}),/日期|跨日補抓/);
});
test('recovering the market does not authorize the old long or short pointer',async()=>{
 const readText=reader();
 const verifyMarket=(s,d)=>verifyCurrentArchive(s,d,{now,readText});
 const oldHash=same.contentSha256;
 const longSha='0423ca250ad6ac26b1ddefc8c45549cdd0cc0c0e2187c9d3fb4734d54982f464';
 const shortSha='78b84640599407313617341c9ca763b5a0194f9f73d9465a7d7186a0d93c858f';
 const long={date,rules:'nextday-daytrade-v1',marketSha256:oldHash,contentSha256:longSha,
  path:'data/nextday-daytrade/archive/'+date+'-'+longSha+'.json'};
 const short={date,rule:'nextday-short-v940-1',marketSha256:oldHash,contentSha256:shortSha,
  path:'data/nextday-short/archive/'+date+'-'+shortSha+'.json'};
 const forbidden=async()=>{throw Error('old archive must not be loaded');};
 await assert.rejects(readNextDayResult({market:recovered,release:long,verifyMarket,readText:forbidden}),/指紋未對齊/);
 await assert.rejects(readNextDayShort({market:recovered,release:short,date,verifyMarket,readText:forbidden}),/當沖空封存尚未發布或未對齊/);
});
