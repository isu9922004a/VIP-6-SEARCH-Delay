import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateNextDay,RULE_VERSION,roundStockPrice} from '../../nextday-daytrade-v1.mjs';
const date='2026-11-30';
function fixture(){
 const bars=Array.from({length:21},(_,i)=>({date:i===20?date:'2026-11-'+String(i+1).padStart(2,'0'),open:99,high:103,low:99,close:100,volume:1200000,turnover:120000000}));
 bars[20]={...bars[20],open:100,high:101.2,low:99.8,close:101,volume:1800000,turnover:181800000};
 return {bars,date,eligible:true,restricted:false};
}
test('verified eligibility required',()=>{assert.equal(evaluateNextDay({...fixture(),eligible:undefined}).status,'INSUFFICIENT_DATA');assert.equal(evaluateNextDay({...fixture(),restricted:true}).status,'EXCLUDED');});
test('future or stale bars rejected',()=>{const x=fixture();x.bars[20].date='2026-12-01';assert.equal(evaluateNextDay(x).status,'INSUFFICIENT_DATA');});
test('missing turnover rejected',()=>{const x=fixture();delete x.bars[20].turnover;assert.equal(evaluateNextDay(x).status,'INSUFFICIENT_DATA');});
test('insufficient liquidity rejected',()=>{const x=fixture();x.bars[20].volume=100;assert.equal(evaluateNextDay(x).status,'FAIL');});
test('invalid costs rejected',()=>assert.equal(evaluateNextDay({...fixture(),feeRate:-1}).status,'INSUFFICIENT_DATA'));
test('duplicate dates rejected',()=>{const x=fixture();x.bars[1].date=x.bars[0].date;assert.equal(evaluateNextDay(x).status,'INSUFFICIENT_DATA');});
test('no invented target or guaranteed entry',()=>{const x=fixture();x.bars.slice(0,-1).forEach(b=>b.high=100.5);const r=evaluateNextDay(x);assert.equal(r.status,'FAIL');assert.equal(r.ruleVersion,RULE_VERSION);});

test('ordinary stock tick boundaries',()=>{for(const [p,down,up] of [[9.999,9.99,10],[49.99,49.95,50],[99.99,99.9,100],[499.99,499.5,500],[999.99,999,1000],[1001,1000,1005]]){assert.equal(roundStockPrice(p,'down'),down);assert.equal(roundStockPrice(p,'up'),up);}});
test('valid candidate with conservative net reward',()=>{const x=fixture();x.bars.slice(0,-1).forEach(b=>b.high=105);const r=evaluateNextDay(x);assert.equal(r.status,'CANDIDATE');assert.ok(r.netRR>=1.5);assert.ok(r.netReward>=.01);assert.ok(r.stop<r.entry&&r.entry<r.target);});

import {scanNextDay} from '../../nextday-daytrade-scan-v1.mjs';
function scanFixture(){
 const {bars}=fixture();bars.slice(0,-1).forEach(b=>b.high=105);
 const q={...bars.at(-1),code:'1234',name:'測試',quoteDate:date,tradeValue:181800000};
 return {date,quotes:[q],eligibility:new Map([[q.code,{date,verified:true,eligible:true,restricted:false}]]),loadVerifiedBars:async()=>({code:q.code,date,verified:true,bars})};
}
test('batch accounts for candidate, exclusion and missing eligibility',async()=>{
 const x=scanFixture();x.quotes.push({...x.quotes[0],code:'2345'},{...x.quotes[0],code:'3456'});
 x.eligibility.set('2345',{date,verified:true,eligible:false,restricted:false});
 const r=await scanNextDay(x);assert.equal(r.done,3);assert.equal(r.candidates.length,1);assert.equal(r.unavailable,1);assert.equal(r.complete,false);assert.deepEqual(r.auditRows.map(a=>a.status),['CANDIDATE','EXCLUDED','INSUFFICIENT_DATA']);
});
test('batch rejects mismatched history and stale eligibility',async()=>{
 const x=scanFixture();const load=x.loadVerifiedBars;x.loadVerifiedBars=async()=>({...await load(),code:'9999'});
 assert.equal((await scanNextDay(x)).unavailable,1);
 x.eligibility.get('1234').date='2026-11-27';assert.equal((await scanNextDay(x)).unavailable,1);
});
test('batch cancellation never returns completed archive',async()=>{
 const x=scanFixture();const c=new AbortController();x.signal=c.signal;x.onProgress=()=>c.abort();
 // Cancellation during acquisition must reject rather than publish a partial result.
 const load=x.loadVerifiedBars;x.loadVerifiedBars=async()=>{c.abort();return load();};
 await assert.rejects(scanNextDay(x),/取消/);
});
test('duplicate universe rejected',async()=>{const x=scanFixture();x.quotes.push(x.quotes[0]);await assert.rejects(scanNextDay(x),/母體/);});

test('cancellation on final progress cannot publish archive',async()=>{const x=scanFixture();const c=new AbortController();x.signal=c.signal;x.onProgress=()=>c.abort();await assert.rejects(scanNextDay(x),/取消/);});

import {normalizeNextDayArchive} from '../../nextday-daytrade-archive-v1.mjs';
test('archive normalization preserves official units and fails closed',async()=>{
 const row={code:'1234',market:'TWSE',quoteDate:'20261130',volume:600000,volumeUnit:'shares',officialTradeValue:50000000,tradeValueSource:'OFFICIAL_REPORTED'};
 const archive={tradeDateIso:date,marketCoverageReady:true,counts:{totalRows:1},rows:[row]};
 const x={archive,date,verifyArchive:async()=>true};
 const [q]=await normalizeNextDayArchive(x);assert.equal(q.quoteDate,date);assert.equal(q.volume,600000);assert.equal(q.tradeValue,50000000);
 await assert.rejects(normalizeNextDayArchive({...x,verifyArchive:async()=>false}),/未核驗/);
 row.volumeUnit='lots';row.tradeValueSource='ESTIMATED';const [bad]=await normalizeNextDayArchive(x);assert.equal(bad.volume,undefined);assert.equal(bad.tradeValue,undefined);
 archive.rows.push(row);archive.counts.totalRows=2;await assert.rejects(normalizeNextDayArchive(x),/異常/);
});

import {makeNextDayHistoryLoader} from '../../nextday-daytrade-archive-v1.mjs';
import {createHash} from 'node:crypto';
test('estimated turnover uses only matched same-session daily report quantity and value',async()=>{
 const row={code:'5227',market:'TPEX',quoteDate:date.replaceAll('-',''),open:22.75,high:22.75,low:21,close:21.65,
  volumeUnit:'shares',volume:95000,tradeValue:2056750,tradeValueSource:'ESTIMATED_CLOSE_X_VOLUME'};
 const archive={tradeDateIso:date,marketCoverageReady:true,contentSha256:'a'.repeat(64),counts:{totalRows:1},rows:[row]};
 const fact={...row,date,verified:true,volume:1099603,tradeValue:23796243};
 const source={market:'TPEX',date,sha256:'b'.repeat(64),count:4712,
  url:'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date='+date.replaceAll('-','/')+'&type=EW&response=json'};
 const liquidity={schema:'LIFELINE_OFFICIAL_TURNOVER_V97',verified:true,date,snapshotContentSha256:archive.contentSha256,
  sources:[source],records:{[row.code]:fact}};
 const x={archive,date,liquidity,verifyArchive:async()=>true};
 const [verified]=await normalizeNextDayArchive(x);
 assert.equal(verified.volume,fact.volume);
 assert.equal(verified.tradeValue,fact.tradeValue);
 assert.deepEqual(verified.turnoverSource,source);
 for(const invalid of [
  {...liquidity,snapshotContentSha256:'c'.repeat(64)},
  {...liquidity,sources:[{...source,sha256:'not-a-receipt'}]},
  {...liquidity,sources:[source,source]},
  {...liquidity,records:{[row.code]:{...fact,close:21.66}}},
  {...liquidity,records:{[row.code]:{...fact,date:'2000-01-01'}}},
 ]){
  const [rejected]=await normalizeNextDayArchive({...x,liquidity:invalid});
  assert.equal(rejected.tradeValue,undefined);
  assert.equal(rejected.turnoverSource,undefined);
 }
 const [existing]=await normalizeNextDayArchive({...x,archive:{...archive,
  rows:[{...row,tradeValueSource:'OFFICIAL_REPORTED',officialTradeValue:50000000}]}});
 assert.equal(existing.volume,row.volume);
 assert.equal(existing.tradeValue,50000000);
 assert.equal(existing.turnoverSource,undefined);
});

test('TWSE eligibility-only receipt is accepted before the statistics table is published',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {buildNextDayEligibility}=await import('../../nextday-daytrade-eligibility-v1.mjs');
 const session='2026-12-02';
 const receipt=async exchange=>JSON.parse(await readFile(new URL(
  '../../evidence/nextday-daytrade/'+session+'/'+exchange+'.txt',import.meta.url),'utf8'));
 const [TWSE,TPEX]=await Promise.all(['twse','tpex'].map(receipt));
 const quotes=[{code:'2330',market:'TWSE'},{code:'5347',market:'TPEX'}];
 const exclusions={ready:true,date:session,twseCodes:[],tpexCodes:[],specialCodes:[]};
 const input={date:session,quotes,exclusions,sources:{TWSE,TPEX}};
 const verified=buildNextDayEligibility(input);
 assert.equal(verified.counts.TWSE.listed,1253);
 assert.equal(verified.counts.TPEX.listed,858);
 for(const quote of quotes)assert.equal(verified.membership.get(quote.code).eligible,true);
 for(const change of [
  value=>value.date='20261201',
  value=>value.tables[1].total--,
  value=>value.tables[1].fields[2]='資格不明',
 ]){
  const invalid=structuredClone(TWSE);
  change(invalid);
  assert.throws(()=>buildNextDayEligibility({...input,sources:{TWSE:invalid,TPEX}}),/TWSE 當沖標的清單/);
 }
});

test('official history loader rejects tampering and noncontiguous sessions',async()=>{
 const {bars}=fixture(),q={code:'1234',market:'TWSE'},digest=s=>createHash('sha256').update(s).digest('hex');
 const h={stock:q.code,market:q.market,closeDate:date,completed:true,securityType:'COMMON',tickRuleVerified:true,volumeUnit:'shares',dailySeriesMeta:{onlyCompletedBars:true},officialArchiveEvidence:{date,stock:q.code},canonicalBars:bars};
 let raw=JSON.stringify(h);
 const manifest={verified:true,date,snapshotContentSha256:'snapshot',universe:1,researchSessions:bars.map(b=>b.date),stocks:{'1234':{code:q.code,market:q.market,path:date+'/1234.json',sha256:digest(raw),bars:21}}};
 const archive={contentSha256:'snapshot',rows:[q]};
 const load=makeNextDayHistoryLoader({manifest,archive,date,readText:async()=>raw,digest});
 assert.equal((await load(q)).bars.length,21);
 raw+=' ';await assert.rejects(load(q),/雜湊/);
 h.canonicalBars=h.canonicalBars.slice(1);raw=JSON.stringify(h);manifest.stocks['1234'].sha256=digest(raw);await assert.rejects(load(q),/未核驗/);
 manifest.stocks['1234'].bars=20;
 assert.equal((await load(q)).shortHistory,true);
 h.canonicalBars[0].date=bars[0].date;raw=JSON.stringify(h);manifest.stocks['1234'].sha256=digest(raw);
 await assert.rejects(load(q),/未核驗/);
});
