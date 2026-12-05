import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detectStockRisk,concentrationWarning,compileChipsRisk,verifyRisk} from '../../chips-risk-v935.mjs';
const x={return5:12,gap:10,prior:2,net:-2,daily:1,volumeRatio:2};
test('warning triggers include exact boundaries and clearing conditions, no missing-to-zero flow',()=>{
 assert.deepEqual(detectStockRisk(x),['late','divergence','stall']);
 assert.deepEqual(detectStockRisk({...x,gap:9,net:2,daily:1.01}),[]);
 assert.deepEqual(detectStockRisk({...x,gap:-3,return5:2,prior:0,net:1,volumeRatio:1.2}),['recovery']);
 assert.equal(detectStockRisk({...x,volumeRatio:0}),null);
 assert.equal(detectStockRisk({...x,net:null}),null);
});
test('concentration requires positive net, at least six stocks and a minority of buyers',()=>{
 const y={members:6,buy:2,net:3,positive:10,top3:7};
 assert.equal(concentrationWarning(y),true);
 assert.equal(concentrationWarning({...y,buy:3}),false);
 assert.equal(concentrationWarning({...y,net:0}),false);
 assert.equal(concentrationWarning({...y,members:5}),false);
 assert.equal(concentrationWarning({...y,top3:11}),null);
});
const dates=Array.from({length:20},(_,i)=>'2026-11-'+String(1+i).padStart(2,'0')),date=dates.at(-1),code='2330',name='台積電',sector='半導體業';
function fixture(){
 const closes=dates.map(()=>100),rows=dates.map(()=>[0,0,0,0]);
 const priced=dates.map((date,i)=>({date,rows:new Map([[code,{code,name,industry:sector,date,close:100,volumeShares:i===19?200:100}]])}));
 return {tradeDate:date,priced,ledgers:[{sector,stocks:[{code,name,closes,rows}]}]};
}
test('only validated same-stock closing and volume receipts can produce risk output',()=>{
 const f=fixture(),p=compileChipsRisk(f);
 assert.deepEqual(p.stocks[0].hits,['stall']);assert.equal(p.cohort,1);
 assert.equal(p.stocks[0].raw.volumeRatio,2);
 f.priced.at(-1).rows.get(code).close=99;
 assert.equal(compileChipsRisk(f),null);
});
test('browser rejects older risk, edited flags and inconsistent volume',()=>{
 const d=compileChipsRisk(fixture());
 const parent={tradeDate:date,cohort:1,sectors:[{name:sector,count:1}],risk:d},h={latest:date,chipsDate:date};
 assert.equal(verifyRisk(parent,h),d);
 assert.equal(verifyRisk(parent,{...h,latest:dates.at(-2)}),null);
 d.stocks[0].raw.volume++;assert.equal(verifyRisk(parent,h),null);
 d.stocks[0].raw.volume--;d.stocks[0].hits.push('late');assert.equal(verifyRisk(parent,h),null);
});
