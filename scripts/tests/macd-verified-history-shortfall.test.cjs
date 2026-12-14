'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Core=require('../../enhanced-macd-v923.js');
const sessions=Array.from({length:Core.HISTORY_SESSIONS},(_,i)=>new Date(Date.UTC(2026,6,i+1)).toISOString().slice(0,10));
const stock={code:'1591',name:'駿吉-KY',market:'TPEX',product:'COMMON',industry:'05',capital:1e8,companyDate:sessions.at(-1),
 bars:sessions.map((date,i)=>i<21?null:{date,open:50,high:51,low:49,close:50,volume:5000000}),
 historyGaps:sessions.slice(0,21).map(date=>({date,type:'OFFICIAL_ABSENT',officialReceiptVerified:true}))};
test('verified shortfall marks the stock ineligible without fabricating a bar or candidate',()=>{
 const outcome=Core.scan([stock],sessions);
 assert.equal(outcome.rows[0].status,'EXCLUDED');
 assert.match(outcome.rows[0].reason,/99 根/);
 assert.equal(outcome.complete,true);
 assert.equal(outcome.qualified.length,0);
 assert.equal(stock.bars.filter(Boolean).length,99);
});
test('unverified gap or a missing receipt still blocks the complete scan',()=>{
 const gaps=stock.historyGaps;
 for(const historyGaps of [gaps.slice(1),gaps.map((v,i)=>i===0?{...v,officialReceiptVerified:false}:v)]){
  const outcome=Core.scan([{...stock,historyGaps}],sessions);
  assert.equal(outcome.rows[0].status,'DATA');
  assert.equal(outcome.complete,false);
 }
});
