import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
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
async function readAssets(dir,manifest){
  const readEntry=async entry=>{
    const bytes=await fs.readFile(path.join(dir,entry.path));
    assert.equal(bytes.length,entry.bytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
    return bytes;
  };
  return Object.fromEntries(await Promise.all(Object.entries(manifest.files).map(async ([kind,e])=>{
    if(kind!=='institutionStocks')return [kind,await readEntry(e)];
    const ids=Array.from({length:manifest.sectorCount},(_,i)=>String(i).padStart(2,'0'));
    assert.deepEqual(Object.keys(e).sort(),ids);
    return [kind,await Promise.all(ids.map(id=>readEntry(e[id])))];
  })));
}
async function assertRoundTrip(source,d,manifest){
  const assets=await readAssets(source,manifest);
  const out=await writeVerifiedChipsRelease(d,manifest,assets);
  assert.deepEqual(out.files,manifest.files);
  assert.equal(await read(d,'manifest.json'),await read(d,archive(out)));
  assert.deepEqual(await readAssets(d,out),assets);
}
test('production-verified repository archive can be retained without changing the receipts',async t=>{
  const d=await fixture(t);
  const manifest=JSON.parse(await read('data/chips','manifest.json'));
  await assertRoundTrip('data/chips',d,manifest);
});
test('extended archive retains optional relative, institution and numerically ordered nested stock assets',async t=>{
  const source=await fixture(t),destination=await fixture(t),{manifest,assets}=await req('2026-12-04');
  const bind=(schema,payload={})=>Buffer.from(JSON.stringify({...payload,schema,tradeDate:manifest.tradeDate,
    sourceSnapshotHash:manifest.sourceSnapshotHash,releaseId:manifest.releaseId,productionReady:true}));
  manifest.sectorCount=12;
  assets.relative=bind('V935_CHIPS_RELATIVE_RELEASE_V1');
  assets.institution=bind('V935_CHIPS_INSTITUTION_RELEASE_V1');
  assets.institutionStocks=Array.from({length:manifest.sectorCount},(_,i)=>bind('V935_CHIPS_INSTITUTION_STOCKS_V1',{sector:'sector-'+i}));
  const written=await writeVerifiedChipsRelease(source,manifest,assets);
  assert.equal(written.files.institutionStocks['10'].path,'releases/'+manifest.releaseId+'/institution-stocks/10.json');
  await assertRoundTrip(source,destination,written);
  const receipt=written.files.institutionStocks['10'];
  await fs.appendFile(path.join(source,receipt.path),'\n');
  await assert.rejects(readAssets(source,written));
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
