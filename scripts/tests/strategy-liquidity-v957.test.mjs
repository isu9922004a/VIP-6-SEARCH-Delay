import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateStrategyLiquidity as gate} from '../../strategy-liquidity-v957.mjs';
const sessions=['2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-21'];
function fixture(){
 const date=sessions.at(-1),code='2330',market='TWSE';
 const bars=sessions.map(date=>({date,volume:1_000_000,open:100,high:102,low:98,close:101}));
 const quote={code,market,quoteDate:date.replaceAll('-',''),volumeUnit:'shares',...bars.at(-1),officialTradeValue:50_000_000,tradeValueSource:'OFFICIAL_REPORTED'};
 const report={stock:code,market,closeDate:date,marketDate:date,completed:true,isComplete:true,volumeUnit:'shares',dailySeriesMeta:{onlyCompletedBars:true},dailySeries:bars};
 return {date,code,market,quote,report,sessions,verified:true,daytrade:true};
}
test('inclusive policy boundaries and exact previous 5 days',()=>assert.equal(gate(fixture()).status,'PASS'));
test('999.999 lots is not rounded into admission',()=>{const x=fixture();x.quote.volume=999_999;assert.equal(gate(x).status,'FAIL')});
test('today high volume cannot hide prior average deficiency',()=>{const x=fixture();x.quote.volume=x.report.dailySeries.at(-1).volume=9_000_000;x.report.dailySeries[0].volume=999_999;assert.equal(gate(x).status,'FAIL')});
test('daytrade amount independent of volume',()=>{const x=fixture();x.quote.officialTradeValue=49_999_999;assert.equal(gate(x).status,'FAIL');x.daytrade=false;assert.equal(gate(x).status,'PASS')});
test('estimates never pass daytrade amount',()=>{const x=fixture();x.quote.tradeValueSource='ESTIMATED';assert.equal(gate(x).status,'DATA')});
test('wrong unit, stale dates, mismatched volume, unverified reports, missing session all fail closed',()=>{for(const change of [x=>x.quote.volumeUnit='lots',x=>x.report.marketDate='2026-12-18',x=>x.report.dailySeries.at(-1).volume++,x=>x.verified=false,x=>x.report.dailySeries.splice(2,1),x=>x.quote.quoteDate='20261218']){const x=fixture();change(x);assert.equal(gate(x).status,'DATA')}});
import {createHash} from 'node:crypto';
import {LIQUIDITY_V957,verifyLiquidityArtifact,liquidityEntry} from '../../strategy-liquidity-v957.mjs';
test('artifact must match current source hashes, full universe, policy and actual stock metrics',async()=>{
 const x=fixture(),m={tradeDateIso:x.date,marketCoverageReady:true,contentSha256:'a'.repeat(64),rows:[x.quote],counts:{totalRows:1}},
 historyManifestHash='b'.repeat(64),value=gate(x),swing=gate({...x,daytrade:false});
 const payload={schema:LIQUIDITY_V957.version,date:x.date,snapshotHash:m.contentSha256,historyManifestHash,
  policy:LIQUIDITY_V957,universe:1,counts:{swing:{PASS:1,FAIL:0,DATA:0},daytrade:{PASS:1,FAIL:0,DATA:0}},
  records:{2330:{code:'2330',market:'TWSE',daytrade:value,swing,historySha256:'c'.repeat(64)}}};
 const seal=p=>({...p,contentSha256:createHash('sha256').update(JSON.stringify(p)).digest('hex')});
 const args={market:m,date:x.date,historyManifestHash};
 assert.equal(liquidityEntry(await verifyLiquidityArtifact(seal(payload),args),'2330',true).status,'PASS');
 assert.equal(await verifyLiquidityArtifact(seal(payload),{...args,historyManifestHash:'d'.repeat(64)}),null);
 const changed=structuredClone(payload);changed.records[2330].daytrade.metrics.todayLots=500;
 assert.equal(await verifyLiquidityArtifact(seal(changed),args),null);
 assert.equal(await verifyLiquidityArtifact({...seal(payload),date:'2026-12-18'},args),null);
 assert.equal(liquidityEntry(null,'2330').status,'DATA');
});
import {filterRankLiquidity} from '../../strategy-liquidity-v957.mjs';
test('verified, full old rank is narrowed before top8; pending is not a confirmed zero',()=>{
 const row=(code)=>({code}),codes=Array.from({length:12},(_,i)=>String(1000+i));
 const rank={date:'2026-12-21',complete:true,unavailable:0,formal:12,rows:codes.map(row),top8:codes.slice(0,8).map(row),observations:[row('1000')]};
 const verified={date:rank.date,snapshotHash:'a'.repeat(64),records:Object.fromEntries(codes.map((c,i)=>[c,{swing:{status:i===0?'FAIL':i===1?'DATA':'PASS',pass:i>=2}}]))};
 const x=filterRankLiquidity(rank,verified);
 assert.equal(x.formal,10);assert.equal(x.complete,false);assert.equal(x.unavailable,1);
 assert.deepEqual(x.top8.map(r=>r.code),codes.slice(2,10));assert.deepEqual(x.observations,[]);
 assert.equal(rank.formal,12);assert.equal(filterRankLiquidity({...rank,rows:rank.top8},verified),null);
 assert.equal(filterRankLiquidity(rank,{...verified,date:'2026-12-18'}),null);
});
