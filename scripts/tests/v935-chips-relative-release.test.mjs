import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {chipsReleaseId,writeVerifiedChipsRelease} from '../v935-chips-archive.mjs';
import {loadRelativeRelease,validateRelativeRelease} from '../../chips-relative-release-v935.mjs';
const model='V935_RELATIVE_FLOW_V1';
const dates=Array.from({length:20},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
const reference={tradeDate:dates.at(-1),releaseId:'0'.repeat(20),sourceSnapshotHash:'a'.repeat(64)};
const stats=n=>({model,ready:true,reason:null,expected:n,matched:n,turnoverTwd:n*400000000,estimatedNetTwd:n*20000000,pct:5});
const relative={...reference,dates,schema:'V935_CHIPS_RELATIVE_RELEASE_V1',productionReady:true,model,cohort:1,
 sectors:[{name:'半導體',members:1,periods:Object.fromEntries([1,3,5,10,20].map(n=>[n,stats(n)])),days:dates.map(date=>({date,...stats(1)}))}]};
const sector={...reference,completeCohortCount:1};
const cohort={dates,cohort:1,buckets:[{name:'半導體',members:1,flows:Array(20).fill(.2)}]};
const bytes=Buffer.from(JSON.stringify(relative)+'\n');
const digest=b=>createHash('sha256').update(b).digest('hex');
const manifest={...reference,schema:'V930_CHIPS_MANIFEST_V1',verified:true,productionReady:true,releaseApproved:true,
  files:{relative:{path:'releases/'+reference.releaseId+'/relative-flow.json',sha256:digest(bytes),bytes:bytes.length}}};
test('published relative loader enforces same amounts, turnover and date/cohort proof',async()=>{
  const result=await loadRelativeRelease(manifest,sector,cohort,{fetcher:async()=>new Response(bytes)});
  assert.equal(result.rows[0].periods[20].pct,5);
  assert.equal(await loadRelativeRelease({...manifest,files:{}},sector,cohort),null);
  await assert.rejects(loadRelativeRelease(manifest,sector,cohort,{fetcher:async()=>new Response('!'+bytes.toString().slice(1))}),/指紋錯誤/);
  const changed=structuredClone(relative); changed.sectors[0].days[2].turnoverTwd+=1e7;
  assert.throws(()=>validateRelativeRelease(changed,sector,cohort),/每日成交額/);
  changed.sectors[0].days[2].pct=changed.sectors[0].days[2].estimatedNetTwd/changed.sectors[0].days[2].turnoverTwd*100;
  assert.throws(()=>validateRelativeRelease(changed,sector,cohort),/期間成交額/);
  assert.throws(()=>validateRelativeRelease({...relative,productionReady:false},sector,cohort),/發布版本/);
});
test('the optional digest binds immutable release and archive, without mutable asset alias',async()=>{
 const d=await mkdtemp(path.join(os.tmpdir(),'v935-relative-'));
 try{
   const base=key=>Buffer.from(JSON.stringify({...reference,schema:'V930_CHIPS_'+key+'_V1',productionReady:true}));
   const s=base('SECTOR'),t=base('STOCKS');
   assert.notEqual(chipsReleaseId(reference.sourceSnapshotHash,[s,t]),chipsReleaseId(reference.sourceSnapshotHash,[s,t,bytes]));
   const out=await writeVerifiedChipsRelease(d,manifest,{sector:s,stocks:t,relative:bytes});
   assert.equal(out.files.relative.sha256,digest(bytes));
   assert.deepEqual(await readFile(path.join(d,out.files.relative.path)),bytes);
   await assert.rejects(readFile(path.join(d,'relative-flow.json')),/ENOENT/);
   await assert.rejects(writeVerifiedChipsRelease(d,manifest,{sector:s,stocks:t,relative:Buffer.concat([bytes,Buffer.from(' ')])}),/deep-equal/);
 }finally{await rm(d,{recursive:true,force:true});}
});
