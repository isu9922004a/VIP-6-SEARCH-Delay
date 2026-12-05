import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {chipsReleaseId,writeVerifiedChipsRelease} from '../v935-chips-archive.mjs';

const req=async date=>{
  const snapshot='a'.repeat(64);
  const id=chipsReleaseId(snapshot,[Buffer.from('sector-'+date),Buffer.from('stocks-'+date)]);
  const manifest={tradeDate:date,sourceSnapshotHash:snapshot,releaseId:id,
    schema:'V930_CHIPS_MANIFEST_V1',verified:true,productionReady:true,releaseApproved:true,generatedAt:date+'T15:00:00Z'};
  const assets=Object.fromEntries(['sector','stocks'].map(key=>[key,Buffer.from(JSON.stringify({
    tradeDate:date,sourceSnapshotHash:snapshot,releaseId:id,productionReady:true,
    schema:key==='sector'?'V930_CHIPS_SECTOR_V1':'V930_CHIPS_STOCKS_V1'
  }))]));
  return {manifest,assets};
};
async function fixture(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'v935-chips-archive-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));return dir;
}
const read=(dir,file)=>fs.readFile(path.join(dir,file),'utf8');
const archive=m=>'archive/'+m.tradeDate+'/'+m.releaseId+'.json';
test('release identity binds both exact input files and market snapshot',()=>{
  const bytes=[Buffer.from('ab'),Buffer.from('c')];
  const id=chipsReleaseId('a'.repeat(64),bytes);
  assert.equal(id,chipsReleaseId('a'.repeat(64),bytes));
  assert.notEqual(id,chipsReleaseId('b'.repeat(64),bytes));
  assert.notEqual(id,chipsReleaseId('a'.repeat(64),[Buffer.from('a'),Buffer.from('bc')]));
});
test('production-verified repository archive can be retained without changing the receipts',async t=>{
  const d=await fixture(t);
  const manifest=JSON.parse(await read('data/chips','manifest.json'));
  const assets=Object.fromEntries(await Promise.all(Object.entries(manifest.files).map(async ([kind,e])=>[kind,await fs.readFile(path.join('data/chips',e.path))])));
  const out=await writeVerifiedChipsRelease(d,manifest,assets);
  assert.deepEqual(out.files,manifest.files);
  assert.equal(await read(d,'manifest.json'),await read(d,archive(out)));
  for(const [kind,entry] of Object.entries(out.files))assert.deepEqual(await fs.readFile(path.join(d,entry.path)),assets[kind]);
});
test('next session advances only the current pointer and leaves prior dated history intact',async t=>{
  const d=await fixture(t),a=await req('2026-12-03'),b=await req('2026-12-04');
  const first=await writeVerifiedChipsRelease(d,a.manifest,a.assets),old=await read(d,archive(first));
  const next=await writeVerifiedChipsRelease(d,b.manifest,b.assets);
  assert.equal(await read(d,archive(first)),old);
  assert.equal(await read(d,'manifest.json'),await read(d,archive(next)));
  await assert.rejects(writeVerifiedChipsRelease(d,a.manifest,a.assets),/不可倒退/);
  assert.equal((JSON.parse(await read(d,'manifest.json'))).tradeDate,'2026-12-04');
});
test('retrying an identical session release does not overwrite archived success time',async t=>{
  const d=await fixture(t),a=await req('2026-12-04');
  await writeVerifiedChipsRelease(d,a.manifest,a.assets);
  const before=await read(d,archive(a.manifest));
  a.manifest.generatedAt='2026-12-05T03:00:00Z';
  await writeVerifiedChipsRelease(d,a.manifest,a.assets);
  assert.equal(await read(d,archive(a.manifest)),before);
});
test('a conflicting or unverifiable release does not replace live data',async t=>{
  const d=await fixture(t),a=await req('2026-12-04');
  await writeVerifiedChipsRelease(d,a.manifest,a.assets);
  const before=await read(d,'manifest.json');
  await assert.rejects(writeVerifiedChipsRelease(d,{...a.manifest,releaseApproved:false},a.assets));
  const changed=JSON.parse(a.assets.sector);changed.extra=1;
  await assert.rejects(writeVerifiedChipsRelease(d,a.manifest,{...a.assets,sector:Buffer.from(JSON.stringify(changed))}));
  assert.equal(await read(d,'manifest.json'),before);
});
