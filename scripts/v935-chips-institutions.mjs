import assert from 'node:assert/strict';
import {keys,verifyInstitution,verifyStockInstitution} from '../chips-institutions-v935.mjs';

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

export function assembleStockInstitution({priced,common,stocks,parent,stockPairs=null}){
 assert.deepEqual(priced.map(p=>p.date),parent.dates);
 assert.equal(common.length,parent.cohort);
 assert.equal(new Set(common).size,common.length);
 const pairIndex=new Map((stockPairs??[]).map(x=>[x.pair.flow.code+':'+x.pair.flow.date,x]));
 if(stockPairs){assert.equal(pairIndex.size,stockPairs.length);assert.equal(pairIndex.size,common.length*parent.dates.length);}
 const groups=new Map(parent.sectors.map(b=>[b.name,[]]));
 for(const code of [...common].sort()){
  const meta=stocks[code],name=meta?.n;
  assert.ok(groups.has(meta?.industry)&&typeof name==='string'&&name.trim()&&priced.at(-1).rows.get(code)?.name===name,'個股識別未核對');
  const closes=[],turnovers=[];
  const rows=priced.map(({date,rows})=>{
   const r=rows.get(code);
   assert.ok(r&&r.date===date&&r.code===code&&r.industry===meta.industry&&r.market===meta.market&&r.close>0);
   const shares=keys.map(k=>r[k+'Shares']);
   assert.ok(shares.every(Number.isSafeInteger)&&shares[0]+shares[1]+shares[2]===shares[3]);
   assert.ok(Number.isFinite(r.close)&&r.close>0);closes.push(r.close);
   if(stockPairs){
     const entry=pairIndex.get(code+':'+date),flow=entry?.pair.flow,quote=entry?.pair.turnover;
     assert.ok(entry?.sector===meta.industry&&flow.verified===true&&quote?.verified===true&&
       flow.close===r.close&&flow.netShares===shares[3]&&flow.market===r.market&&
       quote.close===r.close&&quote.market===r.market&&quote.code===code&&quote.date===date&&
       /^[a-f0-9]{64}$/.test(flow.priceSha256)&&flow.priceSha256===quote.sourceSha256&&quote.basis==='OFFICIAL_REPORTED'&&
       Number.isSafeInteger(quote.tradeValue)&&quote.tradeValue>0,'個股相對資金強度未通過配對');
     turnovers.push(quote.tradeValue);
   }
   return shares.map(n=>n*r.close/1e8);
  });
  groups.get(meta.industry).push({code,name,market:meta.market,rows,closes,...(stockPairs?{turnovers}:{})});
 }
 return parent.sectors.map(({name})=>({sector:name,stocks:groups.get(name)}));
}
export function bindStockInstitution(ledgers,parent){
 return ledgers.map((data,i)=>{
  assert.equal(data.sector,parent.sectors[i].name);
  const doc={...data,schema:'V935_CHIPS_INSTITUTION_STOCKS_V1',productionReady:true,releaseId:parent.releaseId,
    tradeDate:parent.tradeDate,sourceSnapshotHash:parent.sourceSnapshotHash,dates:parent.dates};
  return verifyStockInstitution(doc,parent,data.sector);
 });
}
