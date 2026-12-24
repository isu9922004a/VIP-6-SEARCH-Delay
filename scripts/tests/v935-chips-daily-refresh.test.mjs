import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectChipsSession,selectChipsPublicationSession,selectChipsRefreshWork} from '../v935-chips-session.mjs';

const date='2026-12-15', prior='2026-12-14', hash='a'.repeat(64);
const market={contentSha256:hash,marketCoverageReady:true,tradeDateIso:date};
const calendar={verified:true,sourceSnapshotDate:date,sourceSnapshotHash:hash,dates:[prior,date]};
const index={completed:true,closeDate:date,tradingCalendar:{verified:true,dates:[prior,date]}};
const sessionAt=now=>selectChipsSession({index,calendar,market,now:new Date(now)});
const session=sessionAt('2026-12-15T16:20:00+08:00');
const stocks={schema:'V930_CHIPS_STOCKS_V1',productionReady:true,tradeDate:date,sourceSnapshotHash:hash};
const screen={schema:'SHITOU_AI_SCREEN_V942',date,snapshotHash:hash};
const work=updates=>selectChipsRefreshWork({session,market,stocks,screen,...updates});

test('run automatically for completed weekday, including an overnight late start',()=>{
  assert.deepEqual(session,{eligible:true,date,reason:'SAME_DAY'});
  assert.deepEqual(sessionAt('2026-12-16T00:20:00+08:00'),{eligible:true,date,reason:'AFTER_MIDNIGHT_RECOVERY'});
});
test('never treat pre-close, a holiday, or a mixed-date archive as the latest report',()=>{
  assert.equal(sessionAt('2026-12-15T15:59:00+08:00').eligible,false);
  assert.equal(sessionAt('2026-12-20T19:00:00+08:00').eligible,false);
  assert.throws(()=>selectChipsSession({index,calendar,market:{...market,tradeDateIso:prior},now:new Date('2026-12-15T20:00:00+08:00')}));
  assert.deepEqual(work({session:{eligible:false}}),{rebuild_chips:false,refresh_ai:false});
});
test('verify both official datasets when institutional date or fingerprint is stale',()=>{
  for(const o of [{tradeDate:prior},{sourceSnapshotHash:'b'.repeat(64)},{productionReady:false}])
    assert.deepEqual(work({stocks:{...stocks,...o}}),{rebuild_chips:true,refresh_ai:true});
});
test('retry only the AI screen if institutional files already match the current session',()=>{
  for(const x of [null,{...screen,date:prior},{...screen,snapshotHash:'b'.repeat(64)}])
    assert.deepEqual(work({screen:x}),{rebuild_chips:false,refresh_ai:true});
  assert.deepEqual(work({}),{rebuild_chips:false,refresh_ai:false});
});
test('late credit is retried without invalidating a verified existing AI screen',()=>{
  assert.deepEqual(work({creditReady:false}),{rebuild_chips:true,refresh_ai:false});
});


test('only chips publication recovers a verified final official session on a closed day',()=>{
  const d='2026-12-18';
  const m={...market,tradeDateIso:d,rows:[{market:'TWSE',quoteDate:'20261218'},{market:'TPEX',quoteDate:'20261218'}],counts:{totalRows:2}};
  const opts={index:{completed:true,closeDate:d,tradingCalendar:{verified:true,coverageYear:2026,dates:[d,'2026-12-21']}},calendar:{...calendar,sourceSnapshotDate:d,dates:[d]},market:m,now:new Date('2026-12-20T16:10:00+08:00')};
  assert.equal(selectChipsSession(opts).eligible,false);
  const recovered=selectChipsPublicationSession(opts);
  assert.deepEqual(recovered,{eligible:true,date:d,reason:'VERIFIED_LATE_SESSION'});
  assert.deepEqual(selectChipsRefreshWork({session:recovered,market:m,stocks:{...stocks,tradeDate:d},screen:{...screen,date:d}}),{rebuild_chips:false,refresh_ai:false});
  assert.equal(selectChipsPublicationSession({...opts,market:{...m,rows:m.rows.slice(0,1)}}).eligible,false);
  assert.equal(selectChipsPublicationSession({...opts,index:{...opts.index,closeDate:'2026-12-17'}}).eligible,false);
  assert.equal(selectChipsPublicationSession({...opts,market:{...m,contentSha256:'b'.repeat(64)}}).eligible,false);
  assert.equal(selectChipsPublicationSession({...opts,now:new Date('2026-12-21T15:15:00+08:00')}).eligible,false);
});

test('fourth-board index completion skips only verified closed-window outcomes',async()=>{
 const {shouldSkipFourthIndexReplay}=await import('../v935-chips-session.mjs');
 const opts={index:{...index,closeDate:'2026-12-24',tradingCalendar:{verified:true,sourceSha256:hash,coverageYear:'2026',dates:['2026-12-24','2026-12-28']}},market:{...market,tradeDateIso:'2026-12-24'},calendar:{...calendar,sourceSnapshotDate:'2026-12-24',dates:['2026-12-24']}};
 assert.equal(shouldSkipFourthIndexReplay({...opts,now:new Date('2026-12-25T09:00Z')}),true);
 assert.equal(shouldSkipFourthIndexReplay({...opts,now:new Date('2026-12-27T09:00Z')}),true);
 assert.equal(shouldSkipFourthIndexReplay({...opts,now:new Date('2026-12-24T09:00Z')}),false);
 assert.throws(()=>shouldSkipFourthIndexReplay({...opts,market:{...opts.market,tradeDateIso:'2026-12-23'},now:new Date('2026-12-24T09:00Z')}));
 assert.equal(shouldSkipFourthIndexReplay({...opts,index:{...opts.index,tradingCalendar:{...opts.index.tradingCalendar,sourceSha256:'bad'}},now:new Date('2026-12-25T09:00Z')}),false);
 assert.deepEqual(work({tpexPending:true}),{rebuild_chips:false,refresh_ai:true});
});


test('publish a missing AI screen from current chips and verified rankings before retrying optional credit',()=>{
  assert.deepEqual(work({screen:null,creditReady:false,rankReady:true}),{rebuild_chips:false,refresh_ai:true});
  assert.deepEqual(work({screen:null,creditReady:false,rankReady:false}),{rebuild_chips:true,refresh_ai:true});
  assert.deepEqual(work({screen:null,creditReady:false,rankReady:true,stocks:{...stocks,tradeDate:prior}}),{rebuild_chips:true,refresh_ai:true});
  assert.deepEqual(work({screen:null,creditReady:false,rankReady:true,stocks:{...stocks,productionReady:false}}),{rebuild_chips:true,refresh_ai:true});
  assert.deepEqual(work({screen:null,creditReady:false,rankReady:true,stocks:{...stocks,sourceSnapshotHash:'b'.repeat(64)}}),{rebuild_chips:true,refresh_ai:true});
  assert.deepEqual(work({creditReady:false,rankReady:true}),{rebuild_chips:true,refresh_ai:false});
});
