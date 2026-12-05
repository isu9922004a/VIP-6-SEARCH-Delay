import assert from 'node:assert/strict';
import {keys,verifyInstitution} from '../chips-institutions-v935.mjs';

// Called only after official institutional shares and unadjusted close are
// independently matched by the publisher. Do not reconstruct close using net
// shares: combined net zero can conceal offsetting component positions.
export function assembleInstitution({priced,common,sector}){
 assert.deepEqual(priced.map(x=>x.date),sector.dates);
 assert.equal(new Set(common).size,common.length);
 const buckets=new Map(sector.sectors.map(s=>[s.name,{name:s.name,count:0,rows:sector.dates.map(()=>[0,0,0,0])}]));
 assert.equal(buckets.size,sector.sectors.length);
 for(const code of common){
  const b=buckets.get(priced.at(-1).rows.get(code)?.industry);
  assert.ok(b,'共同樣本未匹配產業');
  b.count++;
  for(const [i,{date,rows}] of priced.entries()){
   const r=rows.get(code);
   assert.ok(r&&r.code===code&&r.date===date&&b.name===r.industry&&Number.isFinite(r.close)&&r.close>0,'缺少同日個股資料');
   const shares=keys.map(k=>r[k+'Shares']);
   assert.ok(shares.every(Number.isSafeInteger));
   assert.equal(shares[0]+shares[1]+shares[2],shares[3]);
   for(const [k,n] of shares.entries()) b.rows[i][k]+=n*r.close/1e8;
  }
 }
 const sectors=[...buckets.values()];
 const market=sector.dates.map((_,i)=>keys.map((_,k)=>sectors.reduce((a,b)=>a+b.rows[i][k],0)));
 return {dates:sector.dates,cohort:common.length,market,sectors};
}
export function bindInstitution(payload,manifest,sector){
 const doc={...payload,schema:'V935_CHIPS_INSTITUTION_RELEASE_V1',tradeDate:manifest.tradeDate,
   releaseId:manifest.releaseId,sourceSnapshotHash:manifest.sourceSnapshotHash,productionReady:true};
 return verifyInstitution(doc,manifest,sector);
}
