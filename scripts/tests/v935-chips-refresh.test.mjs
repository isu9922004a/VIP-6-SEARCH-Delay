import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {assertChipsRefreshHead} from '../refresh-v935-chips.mjs';

const date='2026-12-04',hash='a'.repeat(64);
const chips={tradeDate:date,sourceSnapshotHash:hash,productionReady:true,
 files:{institution:{},relative:{},institutionStocks:{}}};
const market={tradeDateIso:date,contentSha256:hash,marketCoverageReady:true};
const calendar={sourceSnapshotDate:date,sourceSnapshotHash:hash,verified:true,dates:[date]};
const index={closeDate:date,completed:true};

test('same trading day and source identity are checked before and after rebase',()=>{
 assert.doesNotThrow(()=>assertChipsRefreshHead(chips,market,calendar,index));
 const fixed={...market,contentSha256:'b'.repeat(64)};
 assert.throws(()=>assertChipsRefreshHead(chips,fixed,{...calendar,sourceSnapshotHash:fixed.contentSha256},index),/snapshot content changed/);
 const next='2026-12-07';
 assert.throws(()=>assertChipsRefreshHead(chips,{...fixed,tradeDateIso:next},
  {...calendar,sourceSnapshotHash:fixed.contentSha256,sourceSnapshotDate:next,dates:[date,next]},
  {...index,closeDate:next}),/advanced/);
 assert.throws(()=>assertChipsRefreshHead(chips,market,calendar,{...index,completed:false}),/index is incomplete/);
 assert.throws(()=>assertChipsRefreshHead(chips,market,{...calendar,sourceSnapshotHash:'b'.repeat(64)},index),/calendar is not bound/);
});
test('required assets cannot silently be skipped',()=>{
 for(const key of Object.keys(chips.files)){
  const files={...chips.files};delete files[key];
  assert.throws(()=>assertChipsRefreshHead({...chips,files},market,calendar,index),/required V9.35 data files/);
 }
});
test('read-only candidate and scheduled publisher use the same full builder, with a freshness guard immediately before push',()=>{
 const read=name=>readFileSync(new URL('../../.github/workflows/'+name,import.meta.url),'utf8');
 const staging=read('v930-chips-history-price.yml'),daily=read('v930-chips-publish.yml');
 assert.match(staging,/refresh-v935-chips\.mjs build \/tmp\/v930-chips-history \/tmp\/v930-chips-history\/staged\/data\/chips/);
 const updateGuard=daily.match(/^  update:\n    if: >-\n((?:      [^\n]+\n)+)    runs-on:/m)?.[1];
 assert.ok(updateGuard,'the update job must declare an explicit event and source guard');
 assert.match(updateGuard,/github\.ref == 'refs\/heads\/main' &&\s*\(github\.event_name == 'schedule'/);
 assert.match(updateGuard,/github\.event_name != 'workflow_run' \|\|\s*\(github\.event\.workflow_run\.conclusion == 'success' &&\s*github\.event\.workflow_run\.head_branch == 'main' &&\s*github\.event\.workflow_run\.head_repository\.full_name == github\.repository/);
 assert.match(daily,/turnover-audit\.mjs \/tmp\/v930-chips-history\s+node scripts\/refresh-v935-chips\.mjs build/);
 assert.match(daily,/git pull --rebase origin main\s+node scripts\/refresh-v935-chips\.mjs validate-head[^]*?git push origin HEAD:main/);
});
