import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {build,evaluateMa10} from '../build-n-hook-ma10.mjs';

const date='2026-12-17', compact='20261217';
const sha=x=>createHash('sha256').update(x).digest('hex');
const late=[
 [44.5,44.5,41.95,43.5],[42.3,42.9,39.15,40.15],[40.6,42.5,40.6,42.1],[42.45,44.3,42.35,43],
 [43.5,44.3,43.1,43.7],[43.8,45.7,43.8,44.75],[45.65,45.7,42.8,43.25],[43.7,44.7,43.5,44.7],
 [44.85,45,43.55,43.7],[42.5,43,40.95,41.95],[45.6,46.1,45.6,46.1],[48.35,49.6,46,48.9],
 [48.9,53.7,48.6,52.7],[51,51.3,49.05,49.35],[50.6,51.4,49.1,49.25],[49.45,52,48.75,48.75],
 [50.2,52.2,47.3,51.5],[51.5,53.5,51.5,53],
];
function fixture(code='4541',market='TPEX'){
 const names={'4541':'晟田','2330':'測試證券'};
 const bars=[...Array.from({length:48},()=>[43,45,41,44]),...late].map(([open,high,low,close],i)=>
  ({date:new Date(Date.parse(date)-(65-i)*864e5).toISOString().slice(0,10),open,high,low,close,volume:1_000_000}));
 const last=bars.at(-1);
 const raw={stock:code,name:names[code],market,closeDate:date,marketDate:date,completed:true,isComplete:true,
  dailySeriesMeta:{onlyCompletedBars:true,lastDate:date},officialArchiveEvidence:{schema:'OFFICIAL_RESEARCH_ARCHIVE_V1',stock:code,date,market},
  priceAdjustment:{basis:'UNADJUSTED_OFFICIAL_OHLC',verified:true},dailySeries:bars,expectedTradingDates:bars.map(b=>b.date),volumeUnit:'shares',close:last.close};
 const quote={code,name:raw.name,market,quoteDate:compact,open:last.open,high:last.high,low:last.low,close:last.close,volume:last.volume,volumeUnit:'shares'};
 return {raw,quote};
}
function replaceToday(f,patch){
 Object.assign(f.raw.dailySeries.at(-1),patch);
 Object.assign(f.quote,patch);
 f.raw.close=f.quote.close;
}
function sources(...pairs){
 const market={tradeDateIso:date,tradeDate:compact,marketCoverageReady:true,rows:pairs.map(x=>x.quote)};
 market.contentSha256=sha(JSON.stringify(market));
 const manifest={schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,snapshotContentSha256:market.contentSha256,researchSessions:pairs[0].raw.expectedTradingDates,stocks:{}};
 const files=new Map();
 for(const {raw,quote} of pairs){
  const bytes=Buffer.from(JSON.stringify(raw)),path=date+'/'+quote.code+'.json';
  manifest.stocks[quote.code]={code:quote.code,market:quote.market,name:raw.name,ready:true,path,sha256:sha(bytes)};
  files.set(path,bytes);
 }
 return {market,manifest,files,load:path=>files.get(path)};
}

test('10-day pullback and stronger close qualify the known setup',()=>{
 const f=fixture(), result=evaluateMa10(f.raw,date,f.quote.code,f.quote);
 assert.equal(result.candidate?.code,'4541');
 assert.equal(result.candidate.ma10,48.52);
 assert.equal(result.candidate.priorLow,47.3);
 assert.equal(result.candidate.priorHigh,52.2);
});
test('non-confirming candle or high through the peak fail rather than qualify',()=>{
 const f=fixture();
 replaceToday(f,{close:52.2});
 assert.deepEqual(evaluateMa10(f.raw,date,f.quote.code,f.quote),{candidate:null});
 replaceToday(f,{close:53,high:53.7});
 assert.deepEqual(evaluateMa10(f.raw,date,f.quote.code,f.quote),{candidate:null});
});
test('unverified, incomplete and mismatched history are unavailable, never passes',()=>{
 const f=fixture();
 f.raw.priceAdjustment.verified=false;
 assert.equal(evaluateMa10(f.raw,date,f.quote.code,f.quote).reason,'ARCHIVE_MISMATCH');
 f.raw.priceAdjustment.verified=true;
 assert.equal(evaluateMa10(f.raw,date,f.quote.code,{...f.quote,high:53.6}).reason,'QUOTE_MISMATCH');
 f.raw.dailySeries.shift();
 assert.equal(evaluateMa10(f.raw,date,f.quote.code,f.quote).reason,'INSUFFICIENT_DAILY_BARS');
});
test('rejected manifest and changed snapshot fail closed',async()=>{
 const s=sources(fixture(),fixture('2330','TWSE'));
 await assert.rejects(build({...s,manifest:{...s.manifest,date:'2026-12-16'}}),/same date/);
 s.market.rows[0].open=1;
 await assert.rejects(build(s),/same date/);
});
test('zero valid hits differs from partial coverage; verify stock SHA',async()=>{
 const a=fixture(),b=fixture('2330','TWSE');
 replaceToday(a,{close:52.2}); replaceToday(b,{close:52.2});
 const s=sources(a,b), full=await build(s);
 assert.deepEqual([full.complete,full.evaluated,full.candidates.length],[true,2,0]);
 s.files.set(s.manifest.stocks['2330'].path,Buffer.from('{}'));
 const partial=await build(s);
 assert.deepEqual([partial.complete,partial.evaluated,partial.candidates.length],[false,1,0]);
 assert.equal(partial.unavailableReasons.ARCHIVE_DIGEST_MISMATCH,1);
});

test('N hook rejects thin volume, prior five-day deficiency, and unknown volume provenance',()=>{
 const f=fixture();replaceToday(f,{volume:999_999});assert.deepEqual(evaluateMa10(f.raw,date,f.quote.code,f.quote),{candidate:null});
 replaceToday(f,{volume:1_000_000});f.raw.dailySeries.at(-2).volume=999_999;assert.deepEqual(evaluateMa10(f.raw,date,f.quote.code,f.quote),{candidate:null});
 f.raw.dailySeries.at(-2).volume=1_000_000;f.raw.volumeUnit='lots';assert.equal(evaluateMa10(f.raw,date,f.quote.code,f.quote).reason,'LIQUIDITY_DATA_UNVERIFIED');
});
