import test from 'node:test';
import assert from 'node:assert/strict';
import {RISK_POLICY,evaluateBreakoutReview,partitionReview,reviewEntry} from '../../strategy-breakout-review-v958.mjs';
import {filterRankLiquidity} from '../../strategy-liquidity-v957.mjs';
const sessions=['2026-12-17','2026-12-18','2026-12-21','2026-12-22','2026-12-23','2026-12-24'];
function fixture(last={}){
 const date=sessions.at(-1),bars=sessions.map(date=>({date,open:100,high:105,low:95,close:100,volume:1e6}));
 Object.assign(bars.at(-1),last);
 const quote={...bars.at(-1),code:'2330',market:'TWSE',change:bars.at(-1).close-100};
 return {date,quote,sessions,liquidity:{pass:true},report:{stock:quote.code,market:quote.market,closeDate:date,completed:true,isComplete:true,volumeUnit:'shares',dailySeriesMeta:{onlyCompletedBars:true},priceAdjustment:{verified:true,basis:'UNADJUSTED_OFFICIAL_OHLC'},dailySeries:bars}};
}
test('close above prior high passes; wick-only breach moves to waiting',()=>{
 assert.equal(evaluateBreakoutReview(fixture({high:110,close:108})).status,'CLEAR');
 const wait=evaluateBreakoutReview(fixture({high:110,close:104}));
 assert.equal(wait.status,'WAIT');assert.match(wait.reasons[0],/收盤未站上/);
 assert.equal(evaluateBreakoutReview(fixture({high:105,close:104})).status,'CLEAR');
});
test('volume plus long upper wick plus weak close: waiting; merely high volume not exclusion',()=>{
 assert.equal(evaluateBreakoutReview(fixture({open:100,high:105,low:95,close:98,volume:2e6})).status,'WAIT');
 assert.equal(evaluateBreakoutReview(fixture({open:100,high:105,low:95,close:104,volume:2e6})).status,'CLEAR');
});
test('price basis, missing sessions/reference reset and mismatched quote fail closed',()=>{
 for(const mutate of [x=>x.quote.change=99,x=>x.report.dailySeries.pop(),x=>x.quote.volume++,x=>x.report.priceAdjustment.verified=false,x=>x.liquidity.pass=false]){
  const x=fixture();mutate(x);assert.equal(evaluateBreakoutReview(x).status,'DATA');
 }
});
test('preserve liquidity and score; move only priority risk to observations',()=>{
 const clear=evaluateBreakoutReview(fixture({high:110,close:108})),wait=evaluateBreakoutReview(fixture({high:110,close:104}));
 const artifact={date:sessions.at(-1),breakoutReviewPolicy:RISK_POLICY,records:{2330:{swing:{pass:true,status:'PASS'},breakoutReviewV958:wait},2317:{swing:{pass:true,status:'PASS'},breakoutReviewV958:clear},2454:{swing:{pass:true,status:'PASS'}}}};
 const rows=[{code:'2330',score:90},{code:'2317',score:80},{code:'2454',score:70}];
 const rank={date:artifact.date,formal:3,rows,observations:[],unavailable:0,complete:true};
 for(const n of [3,6,8,9]){const v=filterRankLiquidity(rank,artifact,{strategy:n});assert.deepEqual(v.rows,[rows[1]]);assert.equal(v.complete,false);assert.equal(v.unavailable,1);assert.equal(v.observations.length,2);assert.equal(v.breakoutReviewV958.waiting,1);}
 assert.equal(rank.formal,3);assert.equal(filterRankLiquidity(rank,artifact,{strategy:1}).formal,3);
 assert.equal(reviewEntry(null,'2330',8).status,'DATA');assert.equal(partitionReview(rows,artifact,8).waiting.length,1);
});
test('same frozen breakthrough defense that the existing risk card labels failed is moved to WAIT',()=>{
 const x=fixture(),days=Array.from({length:24},(_,i)=>new Date(Date.UTC(2026,10,i+1)).toISOString().slice(0,10));
 const b=days.map(date=>({date,open:100,high:105,low:95,close:100,volume:1e6}));
 Object.assign(b[20],{high:112,close:110});Object.assign(b[21],{high:108,close:104});
 x.date=days.at(-1);x.sessions=days;x.report.closeDate=x.date;x.report.dailySeries=b;x.quote={...b.at(-1),code:'2330',market:'TWSE',change:0};
 const v=evaluateBreakoutReview(x);assert.equal(v.status,'WAIT');assert.ok(v.reasons.some(s=>s.includes('原突破價 105')));
});
