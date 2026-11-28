'use strict';
// V9.30 acceptance: user-approved three-gate rule only.
// Run: node --test scripts/tests/v930-three-gate-acceptance.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../../strategy-low-base-breakout-v929.js');
const scanner = require('../../strategy-low-base-scanner-v929.js');
const AMOUNT = 500000001;
function bars({n=21, today=101, yesterday=100, todayVolume=2001, yesterdayVolume=1000, flat=false}={}) {
  return Array.from({length:n}, (_,i)=>{
    const close=i===n-1?today:i===n-2?yesterday:100;
    return {date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),
      open:flat?close:close-.5, high:flat?close:close+1, low:flat?close:close-1,
      close,volume:i===n-1?todayVolume:i===n-2?yesterdayVolume:1000};
  });
}
test('21 valid bars are sufficient; yesterday equal to its MA20 is allowed',()=>{
  const r=core.compute(bars(),AMOUNT);
  assert.equal(r.eligible,true);
  assert.equal(r.features.ma20Prev,100);
  assert.equal(r.features.ma20,100.05);
  assert.deepEqual(r.checks.map(x=>x.key).sort(),['CROSS20','TRADE_VALUE','VOLUME_PREV']);
});
test('20 bars cannot calculate both daily MA20 values',()=>{
  assert.equal(core.compute(bars({n:20}),AMOUNT).eligible,false);
});
test('volume exactly 2x fails; one share above qualifies',()=>{
  assert.equal(core.compute(bars({todayVolume:2000}),AMOUNT).eligible,false);
  assert.equal(core.compute(bars({todayVolume:2001}),AMOUNT).eligible,true);
});
test('official amount exactly 500 million fails; one dollar above qualifies',()=>{
  assert.equal(core.compute(bars(),500000000).eligible,false);
  assert.equal(core.compute(bars(),AMOUNT).eligible,true);
  assert.equal(core.compute(bars(),null).eligible,false);
});
test('today close equal to MA20 fails despite intraday high exceeding it',()=>{
  assert.equal(core.compute(bars({today:100}),AMOUNT).eligible,false);
});
test('yesterday already above its MA20 is not a new crossing',()=>{
  assert.equal(core.compute(bars({yesterday:101,today:102}),AMOUNT).eligible,false);
});
test('zero denominator cannot qualify',()=>{
  assert.equal(core.compute(bars({yesterdayVolume:0}),AMOUNT).eligible,false);
});
test('flat OHLC and lack of long-history research do not impose extra gates',()=>{
  assert.equal(core.compute(bars({flat:true}),AMOUNT).eligible,true);
});
test('formal ranking: volume ratio, official amount, code; missing score must not exclude',()=>{
  const date='2026-11-27';
  const rows=[
    {code:'2330',ratio:3,amount:600000000,quality:{score:99}},
    {code:'2317',ratio:4,amount:600000000,quality:null},
    {code:'2454',ratio:4,amount:700000000,quality:{score:1}},
    {code:'2303',ratio:4,amount:700000000,quality:null},
    {code:'2308',ratio:2,amount:900000000,eligible:false}
  ].map(x=>({code:x.code,date,eligible:x.eligible!==false,status:x.eligible===false?'FAIL':'PASS',quality:x.quality,
      features:{volumeRatioPrev:x.ratio,amount:x.amount}}));
  const plan={date,items:rows.map(x=>({code:x.code})),marketTotal:rows.length,marketCoverageReady:true,deferred:0};
  const result=scanner.finish(plan,rows,false);
  assert.deepEqual(result.candidates.map(x=>x.code),['2303','2454','2317','2330']);
  assert.deepEqual(result.top8.map(x=>x.code),['2303','2454','2317','2330']);
});
