import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateBreakoutReview,partitionReview,reviewEntry,PRIORITIES,RISK_POLICY} from '../../strategy-breakout-review-v958.mjs';
function fixture(last){
 const dates=Array.from({length:24},(_,i)=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10));
 const bars=dates.map(date=>({date,open:99,high:101,low:98,close:100,volume:2e6}));
 Object.assign(bars.at(-1),last);const date=dates.at(-1),quote={...bars.at(-1),code:'2330',market:'TWSE',change:bars.at(-1).close-bars.at(-2).close};
 return {date,quote,report:{stock:'2330',market:'TWSE',closeDate:date,completed:true,isComplete:true,volumeUnit:'shares',dailySeriesMeta:{onlyCompletedBars:true},priceAdjustment:{verified:true,basis:'UNADJUSTED_OFFICIAL_OHLC'},dailySeries:bars},sessions:dates,liquidity:{pass:true}};
}
test('8 existing risk review distinguishes intraday touch and confirmed strong close without changing rank',()=>{
 const weak=evaluateBreakoutReview(fixture({open:100,high:108,low:98,close:100.5,volume:4e6}));
 const strong=evaluateBreakoutReview(fixture({open:100,high:105,low:99,close:104.5,volume:4e6}));
 const missing=evaluateBreakoutReview({});
 assert.equal(weak.status,'WAIT');assert.ok(weak.reasons.some(r=>r.includes('收盤未站上')));
 assert.equal(strong.status,'CLEAR');assert.equal(missing.status,'DATA');
 const artifact={breakoutReviewPolicy:RISK_POLICY,records:{'1111':{breakoutReviewV958:weak},'2222':{breakoutReviewV958:strong},'3333':{breakoutReviewV958:missing}}};
 const result=partitionReview([{code:'1111',score:99},{code:'2222',score:80},{code:'3333',score:75}],artifact,8);
 assert.deepEqual(result.formal.map(r=>r.row.score),[80]);assert.deepEqual(result.waiting.map(r=>r.row.score),[99]);assert.deepEqual(result.pending.map(r=>r.row.score),[75]);
});
test('5 retains original admission because exact V9.58 overlay did not pass A/B evidence',()=>{
 const weak=evaluateBreakoutReview(fixture({open:100,high:108,low:98,close:100.5,volume:4e6}));
 const artifact={breakoutReviewPolicy:RISK_POLICY,records:{'1111':{breakoutReviewV958:weak}}};
 assert.equal(weak.status,'WAIT');assert.ok(!PRIORITIES.includes(5));assert.equal(reviewEntry(artifact,'1111',5).status,'CLEAR');
 assert.equal(reviewEntry(artifact,'1111',8).status,'WAIT');
});
