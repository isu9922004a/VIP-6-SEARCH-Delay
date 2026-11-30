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
