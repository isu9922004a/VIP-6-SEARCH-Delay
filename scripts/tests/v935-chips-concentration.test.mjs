import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {measureConcentration} from '../../chips-concentration-v935.mjs';
import {assembleChipPeriods} from '../../chips-periodic-v935.mjs';
const get=p=>JSON.parse(fs.readFileSync(new URL('../../data/chips/'+p,import.meta.url)));
const release=get('manifest.json').releaseId;
test('industry concentration uses the sum of positive individual amounts, not the net sector sum',()=>{
 const v=[6,4,3,2,1,.5,-40,0].map((net5,i)=>({code:String(2000+i),net5}));
 const row=measureConcentration(v);
 assert.equal(row.positive,16.5);
 assert.equal(row.net,-23.5);
 assert.equal(row.top3,100*13/16.5);
 assert.equal(row.top5,100*16/16.5);
 assert.equal(row.sell.length,1);
 assert.equal(measureConcentration(v.slice(6)).top3,null);
 assert.equal(measureConcentration(v.slice(0,1)).top5,100);
 assert.throws(()=>measureConcentration([v[0],v[0]]));
 assert.throws(()=>measureConcentration([{...v[0],net5:NaN}]));
});
test('real signed published cohort reproduces all sector 5-day amounts and memberships',()=>{
 const s=get('releases/'+release+'/sector-flow.json'),t=get('releases/'+release+'/stocks-latest.json');
 const data=assembleChipPeriods(s,t);
 for(const b of data.buckets){
   const industry=measureConcentration(b.companies);
   const base=s.sectors.find(x=>x.name===b.name);
   assert.equal(industry.total,base.stockCount);
   assert.ok(Math.abs(industry.net-base.net5dYi)<1e-6);
   assert.ok(industry.top5===null||industry.top5>=industry.top3-1e-12&&industry.top5<=100+1e-12);
 }
});
