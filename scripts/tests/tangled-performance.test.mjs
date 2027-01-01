import {createHash} from 'node:crypto';
import {loadBreakoutAB,buildTangledPerformance} from '../build-quant-v958.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const seal=body=>({...body,contentSha256:createHash('sha256').update(JSON.stringify(body)).digest('hex')});
const market={tradeDateIso:'2026-12-31',contentSha256:'f'.repeat(64)};
function metric(samples,net=-1) {
  return {
    samples, breakoutSamples:samples, hit5PctRate:samples?60:null,
    winRate:samples?50:null, avgMaxGainPct:samples?7:null,
    avgCloseReturnPct:samples ? .5 : null, avgMaePct:samples?-3:null,
    netPositiveRate:samples?40:null, avgNetPct:samples?net:null,
    medianNetPct:samples?-.5:null, failedBreakoutRate:samples?25:null,
    missing:1,immature:0
  };
}
function report() {
  const horizons={t1:metric(35),t3:metric(32),t5:metric(30),t10:metric(29),t20:metric(0)};
  return seal({schema:'BREAKOUT_AB_RESEARCH_V1',asOf:market.tradeDateIso,marketSha256:market.contentSha256,cost:{feeEachSide:.001425,sellTax:.003},
    groups:[
      {strategy:8,variant:'baseline',horizons},
      {strategy:8,variant:'close_confirm',horizons:{...horizons,t5:metric(19,2)}},
      {strategy:5,variant:'baseline',horizons}
    ]});
}
test('8 replay: preserve gross and net, independent horizon labels, isolate strategy',async()=>{
  const out=await buildTangledPerformance({market,build:async()=>report()});
  assert.equal(out.id,'tangled8'); assert.equal(out.source,'replay');
  assert.equal(out.verificationStatus,'VERIFIED');
  assert.equal(out.samples,30); assert.equal(out.avgNetPct,-1);
  assert.equal(out.avgCloseReturnPct,.5); assert.equal(out.rankEligible,true);
  assert.equal(out.horizons.t10.rankEligible,false);
  assert.match(out.horizons.t10.sampleNote,/暫不排勝率名次/);
  assert.equal(out.horizons.t20.avgNetPct,null);
  assert.equal(out.netComparison.length,2);
  assert.equal(out.netComparison[1].horizons.t5.avgNetPct,2);
  assert.equal(out.netComparison[1].horizons.t5.rankEligible,false);
});
test('8 replay: reject stale and wrong-source data',async()=>{
  for(const bad of [{asOf:'2026-12-30'},{marketSha256:'b'.repeat(64)},{schema:'OTHER'},{cost:{feeEachSide:.001,sellTax:.003}}]) {
    const out=await buildTangledPerformance({market,build:async()=>{const {contentSha256,...body}=report(); return seal({...body,...bad});}});
    assert.equal(out.verificationStatus,'DATA');
    assert.equal(out.samples,0); assert.equal(out.winRate,null);
    assert.deepEqual(out.netComparison,[]);
  }
});
test('8 replay: incomplete baseline and loader failure are fail-closed',async()=>{
  for(const build of [async()=>{throw Error('fixture failure')},async()=>{
    const r=report(); delete r.groups[0].horizons.t20; const {contentSha256,...body}=r; return seal(body);
  }]) {
    const out=await buildTangledPerformance({market,build});
    assert.equal(out.verificationStatus,'DATA'); assert.equal(out.avgNetPct,null);
    assert.equal(out.horizons.t5.rankEligible,false);
  }
});

test('AB embedded board requires a valid seal; computed once by caller',async()=>{
  const r=report();
  assert.deepEqual(await loadBreakoutAB({market,build:async()=>r}),r);
  const out=await buildTangledPerformance({market,report:r,build:async()=>{throw Error('must not reload')}});
  assert.equal(out.verificationStatus,'VERIFIED');
  r.groups[0].horizons.t5.avgNetPct=600;
  assert.equal(await loadBreakoutAB({market,build:async()=>r}),null);
  assert.equal((await buildTangledPerformance({market,report:r})).verificationStatus,'DATA');
});