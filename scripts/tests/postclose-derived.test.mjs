import test from 'node:test';
import assert from 'node:assert/strict';
import {planDerived} from '../plan-postclose-derived.mjs';
const date='2026-12-29',h='a'.repeat(64),hh='b'.repeat(64),same={date,snapshotHash:h,historyManifestHash:hh};
const base={market:{tradeDateIso:date,contentSha256:h,marketCoverageReady:true,marketCalendar:{ready:true,closures:[{date:'20261225',name:'休市'}],specialTradingDates:[]}},history:{date,verified:true,snapshotContentSha256:h},historyHash:hh,calendar:{verified:true,historicalSnapshotHash:h,dates:[date,'2026-12-30']},index:{closeDate:date,completed:true}};
test('current official data triggers only missing derivatives, independent forecast and opening',()=>{
 const p=planDerived({...base,price:same,longHistory:same,breadth:same,context:{...same,wind:{TWSE:{},TPEX:{}}},quant:{asOf:date,marketSha256:h},timesfm:{...same,asOf:date},now:new Date('2026-12-30T00:30:00+08:00')});
 assert.equal(p.current,true);assert.equal(p.price,false);assert.equal(p.long,false);assert.equal(p.breadth,false);assert.equal(p.quant,false);assert.equal(p.timesfm,false);assert.equal(p.opening,true);assert.equal(p.aligned,true);
});
test('wrong market or history hashes cannot initiate work for a stale release',()=>{
 for(const mutation of [{market:{...base.market,tradeDateIso:'2026-12-28'}},{history:{...base.history,snapshotContentSha256:'c'.repeat(64)}}]){
  const p=planDerived({...base,...mutation,now:new Date('2026-12-29T23:00:00+08:00')});
  assert.equal(p.current,false);assert.equal(p.price,false);assert.equal(p.timesfm,false);
 }
});
test('pre-open boundary and official holiday/weekend are independent of latest date',()=>{
 const late=planDerived({...base,now:new Date('2026-12-30T08:30:00+08:00')});
 assert.equal(late.current,true);assert.equal(late.forecastOpen,false);assert.equal(late.opening,false);
 const holiday=planDerived({...base,now:new Date('2026-12-25T23:00:00+08:00')});
 assert.equal(holiday.current,false);assert.notEqual(holiday.expected,'2026-12-25');
});
import {publicationState} from '../audit-postclose-publication.mjs';
test('green job does not imply public data; only matching bytes before deadline count',()=>{
 const local={data:{asOf:date,snapshotHash:h,historyManifestHash:hh},sha:'x'};
 const base={date,snapshotHash:h,expectedHistoryHash:hh,local,target:'2026-12-30',isForecast:true,id:'timesfm',job:'success'};
 assert.equal(publicationState({...base,live:null}).state,'PUBLISH_PENDING');
 const early=publicationState({...base,live:local,now:new Date('2026-12-30T08:29:00+08:00')});
 assert.equal(early.state,'PUBLISHED');
 assert.equal(publicationState({...base,live:local,now:new Date('2026-12-30T08:30:00+08:00')}).state,'WAITING');
 assert.equal(publicationState({...base,live:local,previous:early,now:new Date('2026-12-30T09:00:00+08:00')}).state,'PUBLISHED');
 assert.equal(publicationState({...base,live:{...local,sha:'y'},previous:early}).state,'PUBLISH_PENDING');
});

import {readFileSync} from 'node:fs';
test('status Pages publishes a successful changed audit even after intentionally skipped ancestors',()=>{
 const workflow=readFileSync(new URL('../../.github/workflows/postclose-derived.yml',import.meta.url),'utf8');
 const lane=workflow.split('\n  status-pages:\n')[1];
 assert.ok(lane,'status-pages job exists');
 assert.match(lane,/^    needs: audit$/m);
 // An explicit status check disables the implicit success() across skipped ancestors.
 assert.match(lane,/^    if: \$\{\{ !cancelled\(\) && needs\.audit\.result == 'success' && needs\.audit\.outputs\.changed == 'true' \}\}$/m);
 assert.match(lane,/^    uses: \.\/\.github\/workflows\/deploy-data-pages\.yml$/m);
});
