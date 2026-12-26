import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import {createHash} from 'node:crypto';
import {measure,summarize,buildShortPerformance,validateSnapshot,verifyRank} from '../build-short-performance-v959.mjs';
import {latestQuantSession,verifyQuantBoard,loadVerifiedLiquidity,partitionQuantWatchlist,verifyShortPerformance} from '../../strategy-liquidity-v957.mjs';
import {menuReply} from '../../telegram-bot/quant-menu.mjs';
const date='2026-12-24',now=new Date('2026-12-26T04:00:00Z');
const load=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const row=(close,change,open=close,high=close+1,low=close-1)=>({market:'TWSE',close,change,open,high,low,volume:2e6});
test('short horizon excludes price resets, missing sessions and locked prices; gap filter is causal',()=>{
 const prior=Array(5).fill(row(100,0,100,101,99));
 const signal=row(103,3,101,104,100), next=row(99,-4,107,108,98);
 const res=measure({prior,signal,future:[next],market:'TWSE'});
 assert.equal(res.skip,true);assert.equal(res.breakout,true);assert.equal(res.failed,true);assert.ok(res.net<-7);
 assert.equal(measure({prior,signal,future:[{...next,change:0}],market:'TWSE'}),null);
 assert.equal(measure({prior,signal,future:[undefined],market:'TWSE'}),null);
 assert.equal(measure({prior,signal,future:[row(103,0,103,103,103)],market:'TWSE'}),null);
 assert.equal(measure({prior,signal,future:[row(103,0,103,104,102)],market:'TWSE'}).net<0,true);
 const noBreak=row(100,0,100,100.5,99);
 assert.equal(measure({prior,signal:noBreak,future:[row(100,0,100,101,99)],market:'TWSE'}).breakout,false);
 assert.equal(summarize([]).baseline.netPositiveRate,null);
});
test('current official receipt and all three quant boards, WAIT not in clear; stale data fails closed',async()=>{
 const market=await load('data/market/latest.json'),calendar=await load('data/market/research-calendar.json'),index=await load('data/index/TAIEX.json');
 // Derive simulated clock from the official data so daily CI remains deterministic.
 const asOf=market.tradeDateIso, time=new Date(asOf+'T12:00:00Z');
 const artifact=await loadVerifiedLiquidity({date:asOf,market,readText:p=>fs.readFile(p,'utf8')});
 if(!artifact){assert.equal(partitionQuantWatchlist({asOf:asOf,candidates:[]},market,artifact),null);return;}
 for(const [dir,schema] of [['consensus','STRATEGY_CONSENSUS_V1'],['bollinger-squeeze','BOLLINGER_SQUEEZE_V1'],['high-flag','HIGH_FLAG_RELAY_V1']]){
   const b=await load('data/'+dir+'/latest.json');
   // Existing publication may lag in CI. Do not force stale data to pass.
   if(b.asOf!==asOf||b.marketSha256!==market.contentSha256){
      assert.equal(await verifyQuantBoard({board:b,schema,index,calendar,market,now:time}),null);continue;
   }
   assert.equal(await verifyQuantBoard({board:b,schema,index,calendar,market,now:time}),asOf);
   assert.equal(await verifyQuantBoard({board:{...b,marketSha256:'f'.repeat(64)},schema,index,calendar,market,now:time}),null);
   const v=partitionQuantWatchlist(b,market,artifact,{consensus:dir==='consensus'}); assert.ok(v);
   assert.ok(v.clear.every(r=>artifact.records[r.code].breakoutReviewV958.status==='CLEAR'&&r.redFlag===false));
   assert.equal(v.clear.length+v.waiting.length+v.pending.length+v.illiquid.length,v.published);
   if(b.candidates.length){const wrong={...b,candidates:[{...b.candidates[0],close:-1},...b.candidates.slice(1)]};assert.equal(partitionQuantWatchlist(wrong,market,artifact,{consensus:dir==='consensus'}),null);}
 }
 const b=await load('data/perf-5d/latest.json');
 if(b.shortHorizonV959?.asOf===asOf){
   assert.ok(await verifyShortPerformance(b.shortHorizonV959,asOf,market.contentSha256));
   assert.equal(await verifyShortPerformance({...b.shortHorizonV959,contentSha256:'f'.repeat(64)},asOf,market.contentSha256),null);
 }
});
test('calendar never treats older snapshot as latest after next completed session',()=>{
 const index={symbol:'TAIEX',completed:true,closeDate:date,tradingCalendar:{verified:true,coverageYear:2026,dates:[date,'2026-12-28']}};
 assert.equal(latestQuantSession(index,now),date);
 assert.equal(latestQuantSession(index,new Date('2026-12-28T07:00:00Z')),null);
});
test('risk overlay separates clear, wait, incomplete and illiquid; same-market mismatch denied',()=>{
 const codes=['2330','2331','2332','2333'],market={contentSha256:'m',rows:codes.map(code=>({code,close:100,market:'TWSE'})),exclusionStatus:{ready:true,date,twseCodes:[],tpexCodes:[],specialCodes:[]}};
 const records=Object.fromEntries(codes.map((code,i)=>[code,{market:'TWSE',swing:{status:i===3?'FAIL':'PASS',pass:i!==3},breakoutReviewV958:{policy:'POSTCLOSE_BREAKOUT_REVIEW_V958',status:['CLEAR','WAIT','DATA','CLEAR'][i],reasons:i===1?['未守住']:[],warnings:[]}}]));
 const artifact={date,snapshotHash:'m',breakoutReviewPolicy:'POSTCLOSE_BREAKOUT_REVIEW_V958',records};
 const b={asOf:date,universe:4,evaluated:4,totalQualified:4,candidates:codes.map(code=>({code,close:100,market:'TWSE',name:'測試'}))};
 const v=partitionQuantWatchlist(b,market,artifact);
 assert.deepEqual([v.clear.length,v.waiting.length,v.pending.length,v.illiquid.length],[1,1,1,1]);
 const unknown=partitionQuantWatchlist(b,{...market,exclusionStatus:{ready:false}},artifact);
 assert.equal(unknown.clear.length,0);assert.equal(unknown.pending.length,3);
 assert.equal(partitionQuantWatchlist(b,{...market,rows:market.rows.map(q=>({...q,market:'TPEX'}))},artifact),null);
});
test('bullish setup consensus is not permission to buy: weak risk/reward or overheated price waits',()=>{
 const b={asOf:date,totalMatches:1,activeStrategies:[{name:'3｜強勢飆股'},{name:'12｜高檔旗形'}],candidates:[{code:'6285',name:'啟碁',market:'TWSE',close:278.5,hitCount:2,strategies:['3｜強勢飆股','12｜高檔旗形'],lowRrWarning:true}]};
 const market={contentSha256:'m',rows:[{code:'6285',market:'TWSE',close:278.5}],exclusionStatus:{ready:true,date,twseCodes:[],tpexCodes:[],specialCodes:[]}};
 const a={date,snapshotHash:'m',breakoutReviewPolicy:'POSTCLOSE_BREAKOUT_REVIEW_V958',records:{6285:{market:'TWSE',swing:{status:'PASS',pass:true},breakoutReviewV958:{policy:'POSTCLOSE_BREAKOUT_REVIEW_V958',status:'CLEAR',reasons:[],warnings:[],metrics:{ma20GapPct:12}}}}};
 const view=partitionQuantWatchlist(b,market,a,{consensus:true});
 assert.equal(view.clear.length,0);assert.equal(view.waiting.length,1);assert.match(view.waiting[0].biasLabel,/2\/2 套偏多觀察/);
 assert.match(view.waiting[0].bullishReasons.join(' '),/強勢飆股.+高檔旗形/);
 assert.match(view.waiting[0].reviewReasons.join(' '),/賣壓.+漲得較快/);
});
