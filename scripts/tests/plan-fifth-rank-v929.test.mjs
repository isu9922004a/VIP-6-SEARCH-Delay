import test from 'node:test';
import assert from 'node:assert/strict';
import {planFifthRank as plan} from '../plan-fifth-rank-v929.mjs';
const day='2026-12-18', prior='2026-12-17', next='2026-12-21';
const snapshotHash='a'.repeat(64),historyManifestHash='b'.repeat(64);
const make=(date=day)=>{
 const dates=['2026-12-17','2026-12-18',...(date===next?[next]:[])];
 const market={tradeDateIso:date,marketCoverageReady:true,contentSha256:snapshotHash,
  rows:[{code:'2330',market:'TWSE',industryCode:'24',industryName:'半導體業'}]};
 const index={closeDate:date,completed:true,tradingCalendar:{verified:true,coverageYear:2026,dates}};
 const calendar={sourceSnapshotDate:date,sourceSnapshotHash:snapshotHash,verified:true,dates};
 const history={verified:true,date,snapshotContentSha256:snapshotHash,universe:1};
 const previous={schema:'LOW_BASE_BREAKOUT_ARCHIVE_V1',model:'LOW_BASE_VOLUME_BREAKOUT_V1',
  version:'V9.30-THREE-GATE',date:prior,snapshotHash,historyManifestHash,total:1,
  counts:{PASS:0,FAIL:1,EXCLUDED:0,DATA_ERROR:0,INSUFFICIENT_DATA:0},unavailable:0,complete:true,
  marketCoverageReady:true,zeroConfirmed:true,candidates:[],top8:[],fundamentalsConnected:false,
  fundamentalEvidenceHash:null,performanceBacktest:false};
 return {market,index,calendar,history,historyManifestHash,previous};
};
const at=(stamp,input=make())=>plan({...input,now:new Date(stamp+'+08:00')});
test('verified debt can be recovered on weekend, marked non-trading day and next session before open',()=>{
 for(const stamp of ['2026-12-19T13:00:00','2026-12-20T20:30:00','2026-12-21T08:50:00'])
  assert.equal(at(stamp).action,'SCAN',stamp);
 const tradingMonday=make();
 tradingMonday.index.tradingCalendar.dates=[...tradingMonday.index.tradingCalendar.dates,next];
 assert.equal(at('2026-12-21T08:50:00',tradingMonday).date,day);
 assert.equal(at('2026-12-21T09:30:00',tradingMonday).action,'SCAN');
 assert.equal(at('2026-12-21T15:30:00',tradingMonday).action,'WAIT');
 // With Monday absent from the official calendar, it isn't guessed as a session.
 assert.equal(at('2026-12-21T19:00:00').date,day);
});
test('verified new completed session wins; previous official date cannot be carried into current close',()=>{
 const m=make(next);
 assert.equal(at('2026-12-21T16:01:00',m).date,next);
 assert.equal(at('2026-12-21T15:01:00',m).action,'WAIT');
 m.calendar={...m.calendar,sourceSnapshotDate:day};
 assert.equal(at('2026-12-21T16:01:00',m).action,'WAIT');
});
test('missing industry, stale hash, missing history or incomplete index do not authorize a scan',()=>{
 for(const corrupt of [
  x=>delete x.market.rows[0].industryName,
  x=>x.history.snapshotContentSha256='c'.repeat(64),
  x=>x.history.verified=false,
  x=>x.history.universe=2,
  x=>x.index.completed=false,
  x=>x.calendar.sourceSnapshotHash='c'.repeat(64),
  x=>x.market.marketCoverageReady=false,
 ]){const x=make();corrupt(x);assert.equal(at('2026-12-20T20:30:00',x).action,'WAIT');}
});
test('exact valid archive skips scan; different same-day fingerprint or old schema rescans, never overwrite a newer date',()=>{
 const x=make();x.previous.date=day;
 assert.equal(at('2026-12-20T20:30:00',x).action,'CURRENT');
 x.previous.historyManifestHash='c'.repeat(64);
 assert.equal(at('2026-12-20T20:30:00',x).action,'SCAN');
 x.previous.historyManifestHash=historyManifestHash;x.previous.version='V9.29';
 assert.equal(at('2026-12-20T20:30:00',x).action,'SCAN');
 x.previous.date=next;assert.equal(at('2026-12-20T20:30:00',x).action,'WAIT');
});
test('valid partial rank stays partial without an identical re-run or a false zero',()=>{
 const x=make();Object.assign(x.previous,{date:day,complete:false,zeroConfirmed:false,unavailable:1});
 Object.assign(x.previous.counts,{FAIL:0,INSUFFICIENT_DATA:1});
 assert.equal(at('2026-12-20T20:30:00',x).action,'CURRENT');
 x.previous.zeroConfirmed=true;
 assert.equal(at('2026-12-20T20:30:00',x).action,'SCAN');
});
