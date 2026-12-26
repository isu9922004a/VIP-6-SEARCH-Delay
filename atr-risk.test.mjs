import test from 'node:test';
import assert from 'node:assert/strict';
import {computeAtrSeries,atrSummary,atrFromValue,computeTrailingStopSeries,positionSize,verifiedWindowAtr} from './atr-risk.mjs';

const bars=n=>Array.from({length:n},(_,i)=>({
 date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),open:100,high:101,low:99,close:100
}));
test('Wilder seeds with 14 true ranges, including both overnight gaps, then smooths',()=>{
 const b=bars(16);
 Object.assign(b[1],{open:105,high:106,low:104,close:105});
 b[15].high=104;
 const a=computeAtrSeries(b);
 const seed=(6+6+12*2)/14;
 assert.deepEqual(a.slice(0,14),Array(14).fill(null));
 assert.equal(a[14],seed);
 assert.equal(a[15],(13*seed+5)/14);
 assert.equal(atrSummary(b).atr14,a[15]);
 assert.equal(atrSummary(b.slice(0,14)),null);
 assert.equal(atrSummary([]),null);
 assert.equal(atrSummary(null),null);
 assert.deepEqual(computeAtrSeries(bars(3),1),[null,2,2]);
});
test('invalid dates, prices, candle ranges and periods fail closed',()=>{
 for(const patch of [{date:'2026-02-30'},{date:'2026-01-01'},{date:'2025-12-31'},
  {open:0},{open:102},{high:99},{low:101},{close:98},{low:-1},{high:Infinity},{close:NaN},{open:'100'}]){
  const b=bars(15);
  Object.assign(b[1],patch);
  assert.equal(atrSummary(b),null);
  assert.ok(computeTrailingStopSeries(b).every(v=>v===null));
 }
 for(const period of [0,-1,1.5,NaN])assert.equal(atrSummary(bars(15),period),null);
});
test('calendar break discards the previous close, Wilder state and trailing level',()=>{
 const b=bars(32);
 b[15].high=150;
 const isContiguous=(rows,i)=>rows===b&&i!==16;
 const a=computeAtrSeries(b,14,isContiguous),s=computeTrailingStopSeries(b,{isContiguous});
 assert.ok(s[15].stop>100);
 for(const series of [a,s])assert.deepEqual(series.slice(16,30),Array(14).fill(null));
 assert.equal(a[30],2);
 assert.deepEqual(s[30],{stop:95,broken:false});
 assert.equal(atrSummary(b,14,{isContiguous}).atr14,2);
});
test('tier cutoffs, reference distances and non-positive stops',()=>{
 assert.deepEqual(atrSummary(bars(15)),{atr14:2,atrPct:2,tier:'medium',label:'適中',stop2x:96,stop3x:94});
 for(const [value,label] of [[1.79,'平穩'],[1.8,'適中'],[3.49,'適中'],[3.5,'波動較大']])
  assert.equal(atrFromValue(100,value).label,label);
 assert.equal(atrFromValue(10,4).stop3x,null);
 assert.equal(atrFromValue(10,5).stop2x,null);
 assert.equal(atrFromValue(0,1),null);
 assert.equal(atrFromValue(10,null),null);
});
test('ratchet advances, holds through a pullback and marks only strict close breaks',()=>{
 const b=bars(19);
 b[15].high=108;
 const s=computeTrailingStopSeries(b,{multiplier:2});
 assert.equal(s[14].stop,97);
 assert.equal(s[15].stop,103);
 Object.assign(b[16],{high:104,close:103});
 const t=computeTrailingStopSeries(b,{multiplier:2});
 assert.deepEqual(t[16],{stop:103,broken:false});
 assert.deepEqual(t[17],{stop:103,broken:true});
 assert.ok(t.slice(15).every((v,i)=>v.stop>=t[i+14].stop));
 assert.ok(computeTrailingStopSeries(b,{multiplier:100}).every(v=>v===null));
});
test('only matching verified 26-bar releases expose ATR, old snapshots are optional',()=>{
 const b=bars(26),record={state:'ALIGNED',entryGuard:{atr14:2}};
 assert.equal(verifiedWindowAtr(b,record).atr14,2);
 assert.equal(verifiedWindowAtr(b,{...record,atr14:3}),null);
 assert.equal(verifiedWindowAtr(b,{state:'ALIGNED'}),null);
 assert.equal(verifiedWindowAtr(b,{state:'EX_RIGHTS',atr14:2}),null);
 assert.equal(verifiedWindowAtr(b.slice(1),record),null);
 b[0].close=101;
 assert.equal(verifiedWindowAtr(b,record).atr14,2);
 b[1].high=104;
 assert.equal(verifiedWindowAtr(b,record),null);
});
test('sizing uses whole shares with budget and optional capital ceilings',()=>{
 const input={entry:100,stop:94,riskBudget:10000};
 assert.deepEqual(positionSize(input),{ok:true,riskPerShare:6,riskPctOfEntry:6,riskShares:1666,
  affordableShares:null,maxShares:1666,cappedByCapital:false,lots:1,oddShares:666,
  estimatedCost:166600,estimatedMaxLoss:9996,stopInAtr:null,atrHint:null});
 const c=positionSize({...input,capital:100099});
 assert.equal(c.maxShares,1000);
 assert.equal(c.cappedByCapital,true);
 assert.equal(c.estimatedMaxLoss,6000);
 assert.equal(positionSize({...input,capital:99}).maxShares,0);
 assert.equal(positionSize({...input,riskBudget:5}).maxShares,0);
 assert.equal(positionSize({...input,stop:99.8}).maxShares,50000);
 const d=positionSize({entry:97,stop:95.1,riskBudget:10000});
 assert.equal(d.maxShares,5263);
 assert.equal(d.estimatedMaxLoss,9999.7);
 assert.equal(positionSize({entry:0.1,stop:0.09,riskBudget:1,capital:0.3}).maxShares,3);
});
test('ATR hints describe narrow and wide stops without changing share count',()=>{
 for(const [atr14,re] of [[7,/震盪洗出場/],[6,/常見/],[2,/常見/],[1,/縮減部位/]]){
  const r=positionSize({entry:100,stop:94,riskBudget:10000,atr14});
  assert.equal(r.maxShares,1666);
  assert.equal(r.stopInAtr,6/atr14);
  assert.match(r.atrHint,re);
 }
});
test('malformed or unsafe sizing inputs return a useful error',()=>{
 for(const patch of [{entry:0},{entry:-1},{entry:'100'},{stop:0},{stop:-1},{stop:100},{stop:110},
  {riskBudget:0},{riskBudget:-1},{riskBudget:Infinity},{capital:-50},{entry:NaN},{riskBudget:1e25}]){
  const r=positionSize({entry:100,stop:94,riskBudget:10000,...patch});
  assert.equal(r.ok,false);
  assert.ok(r.error);
 }
 assert.equal(positionSize(null).ok,false);
});
