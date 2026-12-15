import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectChipsSession,selectChipsRefreshWork} from '../v935-chips-session.mjs';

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
