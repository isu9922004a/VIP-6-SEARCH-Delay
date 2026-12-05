import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {movementBasis,verifyMovement} from '../v935-chips-movement.mjs';

const dates=Array.from({length:20},(_,i)=>'2026-11-'+String(i+5).padStart(2,'0')),earliestDate='2026-11-04';
const stocks={'2330':{market:'TWSE',industry:'半導體'},'2454':{market:'TWSE',industry:'半導體'},'3105':{market:'TPEX',industry:'光電'}};
const row=(code,totalYi)=>({code,market:stocks[code].market,date:earliestDate,industry:stocks[code].industry,estimatedNetYi:{totalYi}});
const complete=new Map(Object.keys(stocks).map((code,i)=>[stocks[code].market+':'+code,row(code,i-1)]));
test('whole exact cohort produces a verified number even if the aggregate is zero',()=>{
  const b=movementBasis({dates,stocks,earliest:complete,earliestDate});
  assert.deepEqual(b.sectors['半導體'],{cohort:2,matched:2,firstNetYi:-1});
  assert.deepEqual(b.sectors['光電'],{cohort:1,matched:1,firstNetYi:1});
  assert.equal(b.previousDate,dates.at(-2));verifyMovement(b,b);
});
test('a missing, misclassified, or wrong-date stock forbids the whole affected sector arrow',()=>{
  for(const failure of [undefined,{date:'2026-11-03'},{industry:'光電'},{market:'TPEX'}]){
    const partial=new Map(complete);
    if(failure)partial.set('TWSE:2330',{...row('2330',2),...failure});
    else partial.delete('TWSE:2330');
    const b=movementBasis({dates,stocks,earliest:partial,earliestDate});
    assert.deepEqual(b.sectors['半導體'],{cohort:2,matched:1,firstNetYi:null});
    assert.equal(b.sectors['光電'].firstNetYi,1);
    const changed=structuredClone(b);changed.sectors['半導體'].firstNetYi=0;
    assert.throws(()=>verifyMovement(changed,b),/完整產業母體/);
  }
});
test('real 12/03 published cohort and earlier official 12/02 release show per-sector match coverage, not assumed equality',async()=>{
  const read=async x=>JSON.parse(await fs.readFile('data/chips/releases/'+x));
  const a=await read('944c8ad6fdd2f31bb53b/stocks-latest.json'),p=await read('d712cea44c285e3069ba/stocks-latest.json');
  const earliestDate=p.dates[0];
  const earlier=new Map(Object.entries(p.stocks).map(([code,x])=>[x.market+':'+code,{date:earliestDate,code,market:x.market,industry:x.industry,estimatedNetYi:{totalYi:x.s[0][5]}}]));
  const r=movementBasis({dates:a.dates,stocks:a.stocks,earliest:earlier,earliestDate});
  const data=Object.values(r.sectors),ready=data.filter(x=>x.firstNetYi!==null);
  assert.equal(data.length,34);assert.ok(ready.length>0&&ready.length<data.length);
  console.log('V935_MOVEMENT_PUBLISHED_FIXTURE '+JSON.stringify({asOf:a.tradeDate,comparison:r.previousDate,priorAnchor:earliestDate,ready:ready.length,total:data.length}));
});
