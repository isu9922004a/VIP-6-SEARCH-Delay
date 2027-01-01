import test from 'node:test';
import assert from 'node:assert/strict';
import {gapOk,measureTrade,priorFailure,signalRules,summarize,squeeze} from '../backtest-breakout-winrate.mjs';
const b=(date,close=100,open=close,high=Math.max(close,open)+1,low=Math.min(close,open)-1,volume=2e6)=>({date,close,open,high,low,volume});
const hist=Array.from({length:80},(_,i)=>b(new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10)));
test('strict no chase uses observed open only; +3% and below prior high excluded',()=>{
 assert.equal(gapOk(hist.at(-1),b('2026-04-01',103)),false);
 assert.equal(gapOk(hist.at(-1),b('2026-04-01',99),100),false);
 assert.equal(gapOk(hist.at(-1),b('2026-04-01',101),100),true);
});
test('gross break-even is after-cost losing, locked entry and exit excluded',()=>{
 const d=b('2026-04-01');
 const tr=measureTrade({signal:hist.at(-1),history:hist,future:[d],breakout:null});
 assert.equal(tr.gross,0);assert(tr.net<-.58&&tr.net>-.59);
 assert.equal(measureTrade({signal:hist.at(-1),history:hist,future:[b('2026-04-01',100,100,100,100)],breakout:null}),null);
});
test('ATR stop uses prior known value and conservative gap fill',()=>{
 const t=measureTrade({signal:hist.at(-1),history:hist,future:[b('2026-04-01',101,100,101,95),b('2026-04-02',110,100,115,99)],breakout:101,exitMode:'stop'});
 assert.equal(t.gross,-4.0000000000000036);assert(t.stopped);assert.equal(t.mfe,0);
});
test('prior failure uses only completed history',()=>{
 const before=hist.slice(0,-2),d1=b('2026-04-01',104),d2=b('2026-04-02',99);
 assert.equal(priorFailure([...before,d1]),false);assert.equal(priorFailure([...before,d1,d2]),true);
});
test('no fake high confidence for zero samples',()=>{
 const s=summarize([]);assert.equal(s.netPositiveRate,null);assert.equal(s.failedBreakoutRate,null);assert.equal(s.samples,0);
});
test('squeeze requires 80 bars, launch requires prior observed squeeze and strong closing break',()=>{
 assert.equal(squeeze(hist.slice(0,79)),false);
 const prev=hist.slice(0,-1),date=hist.at(-1).date,strong=b(date,105,101,105.4,100.5,4e6),weak=b(date,100.5,101,106,100,4e6);
 const q={code:'2330',name:'台積電',industryName:'半導體業'};
 assert.equal(signalRules([...prev,strong],q,{squeezeObserved:false}).launch,false);
 assert.equal(signalRules([...prev,strong],q,{squeezeObserved:true}).launch,true);
 assert.equal(signalRules([...prev,weak],q,{squeezeObserved:true}).launch,false);
});
