import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {historyInputMatches} from '../../forecast-history-proof.mjs';

const sha=text=>createHash('sha256').update(text).digest('hex');
const seal=body=>JSON.stringify({...body,contentSha256:sha(JSON.stringify(body))});
const original={schema:'LONG_HISTORY_V1',date:'2026-12-31',snapshotHash:sha('m'),historyManifestHash:sha('h'),
 dates:['2026-12-30','2026-12-31'],calendarReceipts:[{month:'202612'}],
 dailyHashes:[{market:'TWSE',date:'2026-12-31',sha256:sha('31')}],
 sources:{TWSE:[{start:'2026-12-01',end:'2026-12-31',sha256:sha('ex')}],TPEX:[]},
 records:{2385:{state:'ALIGNED',verifiedSessions:1,market:'TWSE',sha256:sha('2385'),close:101}}};
const source={asOf:original.date,snapshotHash:original.snapshotHash,historyManifestHash:original.historyManifestHash,longHistorySha256:sha(seal(original))};
const saved=()=>seal(original);
test('same verified input requires no additional file, additive official history preserves the frozen input',async()=>{
 let calls=0;
 assert.equal(await historyInputMatches(source,saved(),()=>{calls++;},sha),true);
 assert.equal(calls,0);
 const more=structuredClone(original);
 more.dailyHashes.push({date:'2026-12-30',market:'TWSE',sha256:sha('30')});
 more.records[2385].verifiedSessions=2;
 assert.equal(await historyInputMatches(source,seal(more),saved,sha),true);
 assert.equal(await historyInputMatches(source,seal(more),()=>null,sha),false);
 assert.equal(await historyInputMatches(source,seal(more),()=>saved()+' ',sha),false);
});
test('amended trading dates, official bytes, ex-rights, missing verification or reduced coverage fail closed',async()=>{
 for (const mutate of [x=>x.date='2027-01-01',x=>x.historyManifestHash=sha('replaced'),x=>x.dailyHashes.pop(),
  x=>x.sources.TWSE[0].sha256=sha('ex change'),x=>x.dates.shift(),x=>x.calendarReceipts.pop(),
  x=>x.records[2385].verifiedSessions=0,x=>x.records[2385].close=99,x=>x.records[2385].state='PENDING']){
  const changed=structuredClone(original);mutate(changed);
  assert.equal(await historyInputMatches(source,seal(changed),saved,sha),false);
 }
});
