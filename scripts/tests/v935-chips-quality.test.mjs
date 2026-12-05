import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculateChipQuality,qualityVersion} from '../../chips-quality-v935.mjs';
const dates=Array.from({length:20},(_,i)=>'2026-11-'+String(1+i).padStart(2,'0'));
const date=dates.at(-1);
const fixture=()=>({
 dates,tradeDate:date,sector:'半導體',stocks:['2301','2302'].map(code=>({code,name:code,
  closes:dates.map((_,i)=>100+i),rows:dates.map((_,i)=>[i>=15?2:1,0,0,i>=15?2:1]),turnovers:dates.map(()=>100e8)}))
});
test('the six weights and underlying same-stock denominators are reproducible',()=>{
 const d=calculateChipQuality(fixture(),'2301',date);
 assert.equal(d.schema,qualityVersion);assert.equal(d.historyValidated,false);
 assert.deepEqual(d.components.map(c=>c.max),[25,20,20,15,10,10]);
 assert.deepEqual(d.components.map(c=>c.score),[17.5,13.33,20,15,10,10]);
 assert.equal(d.score,86);assert.equal(d.grade,'A');
 assert.equal(d.rates[0].turnover,500e8);assert.equal(d.rates[0].net,10e8);
});
test('date mismatch, incomplete traded value and duplicate cohort are ungraded',()=>{
 const l=fixture();
 assert.equal(calculateChipQuality(l,'2301','2026-11-19'),null);
 l.stocks[0].turnovers[19]=0;
 assert.equal(calculateChipQuality(l,'2301',date),null);
 l.stocks[0].turnovers[19]=10;
 l.stocks.push(l.stocks[1]);assert.equal(calculateChipQuality(l,'2301',date),null);
});
test('stock price weakness affects sync and single positive buyer never gets dispersion',()=>{
 const l=fixture();
 l.stocks[1].rows=l.stocks[1].rows.map(()=>[-1,0,0,-1]);l.stocks[0].closes.reverse();
 const q=calculateChipQuality(l,'2301',date);
 assert.equal(q.components[3].score,7.5);
 assert.equal(q.components[4].score,0);
 assert.equal(q.components[5].score,0);
});
