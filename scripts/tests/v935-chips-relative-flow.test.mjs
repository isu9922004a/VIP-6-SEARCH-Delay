import {test} from 'node:test';
import assert from 'node:assert/strict';
import {relativeFlow} from '../../chips-relative-flow-v935.mjs';

const d1='2026-12-03',d2='2026-12-04',cohort=[{code:'2330',market:'TWSE'},{code:'8069',market:'TPEX'}];
const institutional='a'.repeat(64),price='f'.repeat(64);
const input=()=>{
  const flows=[d1,d2].flatMap(date=>cohort.map((member,i)=>({...member,date,verified:true,sourceSha256:institutional,
    priceSha256:price,open:11,high:14,low:9,close:10,volume:1000,netShares:(i===0?1:-1)*(date===d1?10:7)})));
  const turnovers=flows.map(({netShares,priceSha256,...row})=>({...row,sourceSha256:priceSha256,basis:'OFFICIAL_REPORTED',tradeValue:10000}));
  return {dates:[d1,d2],members:cohort,flows,turnovers};
};
test('valid population uses summed signed estimated flow divided by summed reported TWD',()=>{
  const p=input();p.flows[0].netShares=110;
  const r=relativeFlow(p);assert.equal(r.ready,true);assert.equal(r.expected,4);assert.equal(r.matched,4);
  assert.equal(r.estimatedNetTwd,1000);assert.equal(r.turnoverTwd,40000);assert.equal(r.pct,2.5);
});
test('a verified balanced result is genuinely zero',()=>assert.equal(relativeFlow(input()).pct,0));
for(const [name,modify] of [
  ['wrong session',p=>{p.turnovers[0].date='2026-12-02';}],
  ['wrong market',p=>{p.turnovers[0].market='TPEX';}],
  ['different price quote volume',p=>{p.turnovers[0].volume++;}],
  ['estimated turnover',p=>{p.turnovers[0].basis='ESTIMATED_CLOSE_X_VOLUME';}],
  ['different raw receipt',p=>{p.turnovers[0].sourceSha256='e'.repeat(64);}],
  ['missing institutional row',p=>{p.flows.pop();}],
  ['nonpositive turnover',p=>{p.turnovers[0].tradeValue=0;}]
]){
  test(name+' leaves both sides and ratio unknown',()=>{
    const p=input();modify(p);const r=relativeFlow(p);
    assert.equal(r.ready,false);assert.equal(r.pct,null);assert.equal(r.turnoverTwd,null);assert.equal(r.estimatedNetTwd,null);
    assert.equal(r.matched,3);
  });
}
test('duplicate security and session fails closed',()=>{
  const p=input();p.turnovers.push({...p.turnovers[0]});
  assert.equal(relativeFlow(p).reason,'DUPLICATE_SECURITY_SESSION');
});
