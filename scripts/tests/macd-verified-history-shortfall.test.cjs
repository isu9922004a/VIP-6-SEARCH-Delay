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

test('verified first-day ordinary listing is known ineligible, never a fabricated cross',()=>{
 const date=sessions.at(-1), bars=sessions.map((date,i)=>i===sessions.length-1?{date,open:50,high:51,low:49,close:50,volume:5000000}:null);
 const first={...stock,code:'7843',listingDate:date,companyDate:date,historyGaps:[],bars,firstSessionVerified:true};
 const result=Core.scan([first],sessions);
 assert.equal(result.complete,true);
 assert.equal(result.rows[0].status,'EXCLUDED');
 assert.match(result.rows[0].reason,/首日/);
 assert.equal(result.rows[0].gates,undefined);
 assert.equal(result.qualified.length,0);
 assert.equal(first.bars.filter(Boolean).length,1);
 for(const unknown of [{...first,firstSessionVerified:false},{...first,listingDate:sessions.at(-2)},
  {...first,companyDate:sessions.at(-2)},{...first,product:'UNKNOWN'}]){
  assert.equal(Core.scan([unknown],sessions).complete,false);
 }
});
test('late collection allows only the exact last completed session before the next market opens',async()=>{
 const {withinCollectionWindow}=await import('../collect-enhanced-macd-v923.mjs');
 const official={ready:true,source:'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule',closures:[],specialTradingDates:[]};
 const signal='2026-12-18';
 const cases=[
  ['2026-12-18T09:34:59Z',false],['2026-12-18T09:35:00Z',true],
  ['2026-12-19T01:01:00Z',true],['2026-12-20T23:59:00Z',true],
  ['2026-12-21T00:59:00Z',true],['2026-12-21T01:00:00Z',false],
  ['2026-12-21T10:00:00Z',false],['2026-12-26T05:00:00Z',false]
 ];
 for(const [utc,expected] of cases)assert.equal(withinCollectionWindow(signal,new Date(utc),official),expected,utc);
 assert.equal(withinCollectionWindow('2026-12-17',new Date('2026-12-18T01:00:00Z'),official),false);
 assert.equal(withinCollectionWindow(signal,new Date('2026-12-19T02:00:00Z'),{...official,ready:false}),false);
 assert.equal(withinCollectionWindow(signal,new Date('2026-12-19T02:00:00Z'),{...official,specialTradingDates:[{date:'20261219'}]}),false);
});
