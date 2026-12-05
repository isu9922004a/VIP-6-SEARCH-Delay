import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {auditStrategyDates} from '../../chips-rank-health-v935.mjs';

const date='2026-12-04', version='V9.34', dir='./data/web-strategy-ranks/'+date+'/';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=async path=>JSON.parse(await fs.readFile(path,'utf8'));
const manifest=await read(dir+'manifest.json'),snapshotHash=manifest.snapshotHash;
const ranks=await Promise.all(Array.from({length:6},(_,i)=>read(dir+'strategy-'+(i+1)+'.json')));
const universe=ranks[0].total;
// A small synthetic history receipt isolates the validator from a rolling latest.json.
// Keep the actual dated rank rows and coverage, but recompute hashes for this fixture.
const history=JSON.stringify({schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,date,snapshotContentSha256:snapshotHash,universe});
const historyManifestHash=hash(history);
const bytes=ranks.map(r=>JSON.stringify({...r,historyManifestHash}));
const receipt=JSON.stringify({...manifest,historyManifestHash,ranks:Object.fromEntries(bytes.map((data,i)=>[i+1,hash(data)]))});
const fixture=async path=>{
  const number=Number(path.match(/strategy-([1-6])\.json$/)?.[1]);
  const body=path==='./data/research/manifest.json'?history:path===dir+'manifest.json'?receipt:bytes[number-1];
  return body===undefined?new Response(null,{status:404}):new Response(body);
};
test('six rank archives with mixed coverage must not be presented as six complete markets',async()=>{
  const r=await auditStrategyDates({date,snapshotHash,version},fixture);
  assert.deepEqual(r.map(x=>x.status),['partial','complete','partial','partial','partial','complete']);
  assert.ok(r.every(x=>x.date===date));
});
test('corrupt individual archive does not invalidate other same-session archives',async()=>{
  const r=await auditStrategyDates({date,snapshotHash,version},path=>
    path===dir+'strategy-1.json'?new Response('{}'):fixture(path));
  assert.equal(r[0].status,'unverified');assert.equal(r[0].date,null);assert.equal(r[1].status,'complete');
});
test('missing official manifest never falls back to an earlier trading day',async()=>{
  const queried=[];
  const r=await auditStrategyDates({date,snapshotHash,version},path=>{
    queried.push(path);return path.startsWith(dir)?new Response(null,{status:404}):fixture(path);
  });
  assert.equal(queried.length,2);assert.ok(r.every(x=>x.status==='unverified'&&x.date===null));
});
test('a verified history with the wrong content fingerprint fails all strategy dates',async()=>{
  const r=await auditStrategyDates({date,snapshotHash:'a'.repeat(64),version},fixture);
  assert.ok(r.every(x=>x.status==='unverified'));
});

test('strategy resonance reader loads only formal rows, with the same archive authentication',async()=>{
  const {loadVerifiedStrategyRanks}=await import('../../chips-rank-health-v935.mjs');
  const r=await loadVerifiedStrategyRanks({date,snapshotHash,version},fixture);
  assert.ok(ranks[0].observations.length>0);
  assert.deepEqual(r[0].rows,ranks[0].rows);
  assert.deepEqual(r[2].rows,ranks[2].rows);
  const corrupt=await loadVerifiedStrategyRanks({date,snapshotHash,version},path=>
    path===dir+'strategy-3.json'?new Response('{}'):fixture(path));
  assert.deepEqual(corrupt[2].rows,[]);
  assert.equal(corrupt[2].status,'unverified');
});
