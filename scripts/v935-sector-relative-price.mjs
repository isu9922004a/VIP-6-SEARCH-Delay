import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {computePriceRelative} from '../chips-sector-relative-price-v935.mjs';
import {fetchExRights} from './v935-chips-ex-rights.mjs';

export async function buildSectorPriceRelative({dates,ledgers,earliestDate,earliestRows,calendar,
  indexBytes,fetcher=fetch,evidenceDir}){
 assert.deepEqual(dates,calendar.dates.slice(-20));
 assert.equal(calendar.verified,true);const latest=dates.at(-1);
 assert.equal(calendar.sourceSnapshotDate,latest);
 if(earliestDate)assert.equal(earliestDate,calendar.dates.at(-21));
 const periods=earliestDate?[earliestDate,...dates]:dates;
 const bytes=indexBytes??await readFile('data/index/TAIEX.json');
 const index=JSON.parse(bytes);
 assert.equal(index.instrumentType,'TAIEX');assert.equal(index.market,'TWSE_INDEX');
 assert.equal(index.closeDate,latest);assert.equal(index.completed,true);
 assert.equal(index.priceAdjustment?.basis,'OFFICIAL_INDEX_LEVEL');assert.equal(index.priceAdjustment?.verified,true);
 assert.equal(index.dailySeriesMeta?.onlyCompletedBars,true);assert.equal(index.tradingCalendar?.verified,true);
 assert.deepEqual(index.tradingCalendar.dates.filter(d=>d<=latest).slice(-periods.length),periods);
 const closes=new Map(index.dailySeries.filter(b=>periods.includes(b.date)).map(b=>[b.date,b.close]));
 assert.equal(index.dailySeries.filter(b=>periods.includes(b.date)).length,periods.length);
 assert.equal(closes.size,periods.length);assert.equal(closes.get(latest),index.close);
 const start=periods[1],days=Math.floor((Date.parse(latest)-Date.parse(start))/86400000);
 const ranges=days<=31?[[start,latest]]:[[start,periods[10]],[periods[11],latest]];
 const receipts=[],events=new Map();
 await Promise.all(['TPEX','TWSE'].map(async market=>{
  const found=new Map(),raw=[];
  for(const [start,end] of ranges)raw.push(await fetchExRights({market,start,end,fetcher,evidenceDir:ranges.length===1?evidenceDir:undefined}));
  for(const q of raw){const {rows,...meta}=q;receipts.push(meta);for(const [day,code] of rows){
   if(!found.has(code))found.set(code,[]);found.get(code).push(day);
  }}
  events.set(market,found);
 }));
 const sectors=ledgers.map(({sector,stocks})=>({sector,stocks:stocks.map(s=>{
   const first=earliestRows?.get(s.market+':'+s.code);
   return {...s,closes:earliestDate?[first?.date===earliestDate?first.close:null,...s.closes]:s.closes};
 })}));
 const result=computePriceRelative({dates:periods,sectors,index:closes,events});assert.ok(result);
 return {...result,earliestDate:earliestDate??null,indexSource:index.sourceReceipt,
   indexSha256:createHash('sha256').update(bytes).digest('hex'),
   eventReceipts:receipts.sort((a,b)=>a.market.localeCompare(b.market)||a.start.localeCompare(b.start))};
}
