import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {loadLongHistory,longHistoryLines,longHistoryCompact,verifiedLongHistoryRecord} from '../../stock-long-history-v964.mjs';
import {comparableSuffix,computeMetrics,attachComparisons,parseReferenceDay,makeLongHistoryShards} from '../build-long-history.mjs';
import {buildDirectionCheck,directionMacd} from '../../stock-direction-v963.mjs';
import {sourceUrl} from '../build-official-research-history.mjs';
import {exRightsSource,exRightsSchema} from '../v935-chips-ex-rights.mjs';
const hash='a'.repeat(64),market='TWSE',code='3042',sha=b=>createHash('sha256').update(b).digest('hex');
const dates=Array.from({length:252},(_,i)=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10));
const date=dates.at(-1),group=(arr,key)=>{const o=new Map;for(const x of arr){const k=key(x);if(!o.has(k))o.set(k,[]);o.get(k).push(x);}return [...o.values()];};
const receipts=group(dates,d=>d.slice(0,7)).map(g=>({status:'OK',month:g[0].slice(0,7),source:'https://www.twse.com.tw/exchangeReport/FMTQIK?response=json&date='+g[0].slice(0,7).replace('-','')+'01',sha256:hash,dates:g}));
const bars=dates.map((date,i)=>({date,close:100+i/10,open:100+i/10,high:101+i/10,low:99+i/10,reference:100+(i-1)/10,volume:1000000}));
const ledgers=receipts.map(r=>({market,schema:exRightsSchema,start:r.dates[0],end:r.dates.at(-1),url:exRightsSource(market,r.dates[0],r.dates.at(-1)),sha256:hash,count:0,rows:[]}));
const days=new Map(bars.map(b=>[market+'-'+b.date,{market,date:b.date,url:sourceUrl(market,b.date),sha256:hash,rows:new Map([[code,b]])}]));
const raw={stock:code,market,closeDate:date,close:bars.at(-1).close,completed:true,isComplete:true,securityType:'COMMON',tickRuleVerified:true,volumeUnit:'shares',priceAdjustment:{basis:'UNADJUSTED_OFFICIAL_OHLC',verified:true,corporateActionsVerified:false},
 canonicalBars:bars.slice(-160),dailySeries:bars.slice(-160),tradingCalendar:{verified:true,dates,source:'official'},dailySeriesMeta:{onlyCompletedBars:true,lastDate:date},
 officialArchiveEvidence:{schema:'OFFICIAL_RESEARCH_ARCHIVE_V1',stock:code,market,date,sourceDays:bars.slice(-160).map(b=>({date:b.date,source:sourceUrl(market,b.date),sourceSha256:hash}))}};
const proof={date,code,market,sha256:hash},params={raw,proof,snapshotHash:hash,historyManifestHash:hash};
const metrics=computeMetrics(bars);
function fixture(){
 const {returns,...rest}=metrics;
 return {schema:'LONG_HISTORY_V1',date,snapshotHash:hash,historyManifestHash:hash,dates,calendarReceipts:receipts,
  dailyHashes:[...days.values()].map(({rows,...d})=>d),sources:{TWSE:ledgers,TPEX:[]},counts:{},
  records:{[code]:{market,sha256:hash,close:raw.close,state:'ALIGNED',verifiedSessions:252,firstDate:dates[0],stopReason:'FULL',...rest,
  rs20:{percentile:50,cohort:3,universe:5,returnPct:1},rs60:{percentile:50,cohort:3,universe:5,returnPct:2},rs120:{percentile:99,cohort:3,universe:5,returnPct:3},
  sector:{industryCode:'28',name:'電子零組件業',cohort:10,advancing:6,breadthPct:60,rs60Pct:5,rs60Cohort:8}}}};
}
const encode=p=>JSON.stringify({...p,contentSha256:sha(JSON.stringify(p))});
test('verified 252 completed comparable sessions, official URL and same-date sealed report',async()=>{
 const p=fixture(),context=await loadLongHistory(()=>encode(p),params);
 assert.ok(context);assert.equal(context.record.high252,bars.at(-1).high);
 assert.match(longHistoryLines(context).join('\n'),/一年高點5%內/);
 assert.match(longHistoryLines(context).join('\n'),/3\/5 檔.*不是 RSI/);
 assert.match(longHistoryCompact(context),/60日相對強度百分位 50.*6\/10/);
 assert.equal(verifiedLongHistoryRecord(context,params),context.record);
 assert.equal(verifiedLongHistoryRecord({...context},params),null);
});
test('reject stale, bad hash, different report, missing price reference and ex-rights receipt',async()=>{
 for(const mutate of [
  p=>p.date='2026-01-01',
  p=>p.records[code].sha256='b'.repeat(64),
  p=>p.dailyHashes.pop(),
  p=>p.calendarReceipts.pop(),
  p=>p.sources.TWSE.pop(),
  p=>p.dailyHashes.at(-1).url='https://unverified.example.com',
  p=>p.sources.TWSE.at(-1).rows.push([date,code]),
  p=>p.records[code].distanceHighPct=10,
  p=>p.records[code].macd.hist=null,
 ]){const p=structuredClone(fixture());mutate(p);assert.equal(await loadLongHistory(()=>encode(p),params),null);}
 const p=fixture(),invalid=JSON.parse(encode(p));invalid.records[code].close=123;
 assert.equal(await loadLongHistory(()=>JSON.stringify(invalid),params),null);
 assert.equal(await loadLongHistory(()=>encode(p),{...params,historyManifestHash:'c'.repeat(64)}),null);
 assert.equal(await loadLongHistory(()=>{throw Error('no release')},params),null);
 assert.equal(longHistoryCompact(null),'');
});
test('long-history context enables MACD and MA60 only with verified 26-day base',async()=>{
 const context=await loadLongHistory(()=>encode(fixture()),params);
 const release={schema:'PRICE_WINDOW_V1',date,snapshotHash:hash,historyManifestHash:hash,dates:dates.slice(-26),
 records:{[code]:{market,state:'ALIGNED',sha256:hash}},sources:{[market]:[{market,sha256:hash,rows:[]}]}};
 const r=buildDirectionCheck({raw,proof,release,longHistory:context});
 // stock's actual verified bars still governed by education/risk checks.
 assert.equal(r.trend.ma60,metrics.ma60);assert.deepEqual(r.momentum.macd,metrics.macd);
 release.records[code].state='EX_RIGHTS';
 const rejected=buildDirectionCheck({raw,proof,release,longHistory:context});
 assert.equal(rejected.momentum.state,'PENDING');assert.equal(rejected.trend.state,'PENDING');
});
test('split/rebalance reference reset, ex date, gap, mismatched quote and known corporate action cut the window',()=>{
 const arg={dates,market,code,days,ledgers,report:raw,current:bars.at(-1)};
 let r=comparableSuffix(arg);
 assert.equal(r.bars.length,252);assert.equal(r.reportOverlap,160);assert.equal(r.sameSourceBytes,160);
 const ex=structuredClone(ledgers),d=dates.at(-50);
 const l=ex.find(x=>x.start<=d&&x.end>=d);l.rows.push([d,code]);l.count++;
 r=comparableSuffix({...arg,ledgers:ex});assert.equal(r.bars.length,49);assert.equal(r.stopReason,'EX_RIGHTS');
 assert.equal(computeMetrics(r.bars).macd,null);
 const gap=new Map(days);gap.delete(market+'-'+dates.at(-65));
 r=comparableSuffix({...arg,days:gap});assert.equal(r.bars.length,64);assert.equal(r.stopReason,'QUOTE');assert.ok(computeMetrics(r.bars).macd);assert.equal(computeMetrics(r.bars).high252,null);
 const reset=new Map(days),b=bars.at(-60);reset.set(market+'-'+b.date,{...days.get(market+'-'+b.date),rows:new Map([[code,{...b,reference:99}]])});
 r=comparableSuffix({...arg,days:reset});assert.equal(r.bars.length,59);assert.equal(r.stopReason,'REFERENCE_RESET');
 const different=new Map(days);different.set(market+'-'+date,{...days.get(market+'-'+date),rows:new Map([[code,{...bars.at(-1),close:90}]])});
 assert.equal(comparableSuffix({...arg,days:different}).bars.length,0);
 assert.equal(comparableSuffix({...arg,report:{...raw,corporateActions:[{date}]}}).bars.length,0);
});
test('MACD is same direction formula from at most 120 verified sessions; 252 requires all 252',()=>{
 assert.deepEqual(metrics.macd,directionMacd(bars.slice(-120)));assert.ok(metrics.ma60>0);
 assert.equal(computeMetrics(bars.slice(-59)).macd,null);
 assert.equal(computeMetrics(bars.slice(-251)).high252,null);
 assert.equal(computeMetrics(bars.slice(-251)).distanceHighPct,null);
});
test('ranks same-market comparable returns and excludes missing; sectors based on official quote breadth',()=>{
 const rows=['1111','1112','1113','2221'].map((code,i)=>({code,market:i<3?'TWSE':'TPEX',volume:100,pct:i%2===0?1:-1,industryCode:'01',industryName:'水泥工業'}));
 const records=Object.fromEntries(rows.map(q=>[q.code,{rs20:null,rs60:null,rs120:null,sector:null}]));
 attachComparisons(records,rows,{'1111':{20:5},'1112':{20:7},'2221':{20:100}});
 assert.equal(records['1111'].rs20.percentile,0);assert.equal(records['1112'].rs20.percentile,100);
 assert.equal(records['1111'].rs20.cohort,2);assert.equal(records['1111'].rs20.universe,3);
 assert.equal(records['1113'].rs20,null);assert.equal(records['2221'].rs20,null);
 assert.equal(records['1111'].sector.advancing,2);assert.equal(records['1111'].sector.cohort,3);
});

test('ex-rights and reference-price reset explain why a full year cannot be compared',async()=>{
 const p=fixture(),r=p.records[code];Object.assign(r,{verifiedSessions:130,firstDate:dates.at(-130),high252:null,distanceHighPct:null,stopReason:'EX_RIGHTS'});
 const x=await loadLongHistory(()=>encode(p),params);
 assert.ok(x);assert.match(longHistoryLines(x).join(' '),/一年高點暫不判讀（期間曾除權息，未還原價不能直接比較）.*130\/252/);
 assert.match(longHistoryCompact(x),/一年高點暫不判讀（期間曾除權息）/);
 r.stopReason='REFERENCE_RESET';const y=await loadLongHistory(()=>encode(p),params);assert.match(longHistoryCompact(y),/價格基準曾改變/);
 r.stopReason='QUOTE';const z=await loadLongHistory(()=>encode(p),params);assert.match(longHistoryLines(z).join(' '),/完整一年可比資料尚未核對/);
});

test('Worker cold-load shard: exact market/prefix, canonical digest link and identical interpretation; no monolith fallback',async()=>{
 const p=fixture(),full={...p,contentSha256:sha(JSON.stringify(p))};
 const shards=makeLongHistoryShards(full),expected='data/long-history/shards/TWSE-3.json';assert.equal(shards.size,18);
 const shard=shards.get('TWSE-3.json'),original=await loadLongHistory(()=>encode(p),params),calls=[];
 const x=await loadLongHistory(path=>{calls.push(path);assert.equal(path,expected);return JSON.stringify(shard);},{...params,preferShard:true});
 assert.ok(x);assert.deepEqual(x.record,original.record);assert.deepEqual(longHistoryLines(x),longHistoryLines(original));assert.deepEqual(calls,[expected]);assert.equal(shard.rootContentSha256,full.contentSha256);
 const {contentSha256,...body}=structuredClone(shard);body.records[code].ma60=999;
 assert.equal(await loadLongHistory(()=>JSON.stringify({...body,contentSha256}),{...params,preferShard:true}),null);
 const wrong={...body,shard:{market:'TWSE',prefix:'5'}};assert.equal(await loadLongHistory(()=>encode(wrong),{...params,preferShard:true}),null);
 assert.equal(await loadLongHistory(()=>JSON.stringify(shards.get('TPEX-3.json')),{...params,preferShard:true}),null);
 calls.length=0;assert.equal(await loadLongHistory(path=>{calls.push(path);throw Error('missing shard')},{...params,preferShard:true}),null);assert.deepEqual(calls,[expected]);
 // The mobile website canonical route is unchanged.
 assert.ok(await loadLongHistory(()=>encode(p),params));
});
