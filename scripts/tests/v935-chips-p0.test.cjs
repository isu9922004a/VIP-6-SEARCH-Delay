'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {assess}=require('../../chips-health-v935.js');
const d='2026-12-04', old='2026-12-03', monday='2026-12-07', hash='a'.repeat(64);
const base=()=>({
  calendar:{verified:true,sourceSnapshotDate:d,sourceSnapshotHash:hash,dates:[old,d]},
  market:{tradeDateIso:d,contentSha256:hash,marketCoverageReady:true},
  index:{completed:true,closeDate:d,tradingCalendar:{verified:true,dates:[old,d,monday]}},
  manifest:{schema:'V930_CHIPS_MANIFEST_V1',tradeDate:d,sourceSnapshotHash:hash,releaseId:'c'.repeat(20),verified:true,
    productionReady:true,releaseApproved:true,universe:10,matched:8,missing:2,complete20DayCohort:7,
    generatedAt:'2026-12-04T14:00:00.000Z'},
  sector:{tradeDate:d,sourceSnapshotHash:hash,releaseId:'c'.repeat(20),estimatedValue:true,completeCohortCount:7,latestMatched:8}
});
const pick=async (now, change, manual=false)=>{
  const {selectChipsSession}=await import('../v935-chips-session.mjs');
  const input=base();change?.(input);
  return selectChipsSession({...input,now:new Date(now),manual});
};
test('reports same-day cohort scope and a separate same-day matching percentage',()=>{
  const r=assess(base()); assert.equal(r.status,'partial'); assert.equal(r.coveragePct,80);assert.equal(r.commonCohort,7);
  assert.match(r.moneyNotice,/不是實際成交金額/);
});
test('older chips release keeps its own date and denominator',()=>{
  const b=base();b.manifest.tradeDate=b.sector.tradeDate=old;
  b.manifest.sourceSnapshotHash=b.sector.sourceSnapshotHash='f'.repeat(64);
  const r=assess(b); assert.equal(r.latest,d);assert.equal(r.chipsDate,old);assert.equal(r.universe,10);assert.equal(r.status,'updating');
});
test('missing inputs are unknown, never substituted with 0',()=>{
  assert.equal(assess({}).coveragePct,null); assert.equal(assess({}).status,'insufficient');
  const b=base();delete b.sector;assert.equal(assess(b).status,'updating');assert.equal(assess(b).matched,null);
});
test('misdated market snapshot refuses a confirmed target',()=>{
  const b=base();b.market.tradeDateIso=old; assert.equal(assess(b).status,'error');assert.equal(assess(b).latest,null);
});
test('same-session incompatible content fingerprint fails closed',()=>{
  const b=base();b.manifest.sourceSnapshotHash=b.sector.sourceSnapshotHash='b'.repeat(64);
  assert.equal(assess(b).status,'error');
});
test('future or mismatching release and sector dates never count',()=>{
  const b=base();b.sector.tradeDate=monday;assert.equal(assess(b).status,'error');
  b.manifest.tradeDate=monday;assert.equal(assess(b).status,'error');
});
test('cannot mistake bad counters or unapproved releases for full coverage',()=>{
  const b=base();b.manifest.missing=0;assert.equal(assess(b).status,'error');
  b.manifest.missing=2;b.manifest.releaseApproved=false;assert.equal(assess(b).status,'error');
});
test('full same-day matching is not full 20-day market coverage',()=>{
  const b=base();Object.assign(b.manifest,{matched:10,missing:0});b.sector.latestMatched=10;
  assert.equal(assess(b).coveragePct,100);assert.equal(assess(b).status,'partial');
  b.manifest.complete20DayCohort=b.sector.completeCohortCount=10;
  assert.equal(assess(b).status,'complete');
});
test('scheduled current Taiwan session is selected after close',async()=>{
  assert.deepEqual(await pick('2026-12-04T12:00:00Z'),{eligible:true,date:d,reason:'SAME_DAY'});
});
test('observed delayed GitHub run starts Saturday morning and recovers verified Friday',async()=>{
  assert.deepEqual(await pick('2026-12-04T20:08:59Z'),{eligible:true,date:d,reason:'AFTER_MIDNIGHT_RECOVERY'});
});
test('recovery window ends at 08:45 Taipei and cannot reuse Friday on Sunday',async()=>{
  assert.equal((await pick('2026-12-05T00:45:00Z')).eligible,false);
  assert.equal((await pick('2026-12-05T18:00:00Z')).eligible,false);
});
test('a stale market snapshot must not get re-published on a new trading afternoon',async()=>{
  await assert.rejects(pick('2026-12-07T12:00:00Z'),/未通過同日核驗/);
});
test('same-day snapshot hash and independent completed index are mandatory, including manual mode',async()=>{
  await assert.rejects(pick('2026-12-05T02:00:00Z',b=>{b.market.contentSha256='b'.repeat(64);},true),/未通過同日核驗/);
  await assert.rejects(pick('2026-12-04T20:08:59Z',b=>{b.index.completed=false;}),/未通過同日核驗/);
});
test('manual recovery can target the latest known Friday on the weekend, never unfinished Monday',async()=>{
  assert.equal((await pick('2026-12-05T02:00:00Z',undefined,true)).date,d);
  await assert.rejects(pick('2026-12-07T01:00:00Z',b=>{
    b.market.tradeDateIso=b.calendar.sourceSnapshotDate=b.index.closeDate=monday;b.calendar.dates.push(monday);
  },true),/未通過同日核驗/);
});
test('unverified official trading calendar stops the job',async()=>{
  await assert.rejects(pick('2026-12-04T20:08:59Z',b=>{b.calendar.verified=false;}),/日曆未核驗/);
});
