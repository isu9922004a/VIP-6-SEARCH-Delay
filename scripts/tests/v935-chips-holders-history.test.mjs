import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {findPriorHolders} from '../v935-chips-holders-history.mjs';
import {holdersSchema,holdersSource,validateHolders,holderChanges,holderChangeSummary} from '../../chips-holders-v935.mjs';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const snapshot='1'.repeat(64);
const make=(tradeDate,dataDate,rows)=>({schema:holdersSchema,source:holdersSource,sha256:'2'.repeat(64),tradeDate,dataDate,cohort:rows.length,rows});
const latest=make('2026-12-07','2026-12-04',[['9001',600,90,1000],['9002',200,40,1000]]);
const baseline=make('2026-12-02','2026-11-27',[['9001',490,127,1000],['9003',500,40,1020]]);
const dates=['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-07'];
async function seal(root,holdings,id,generatedAt,corrupt=false){
 const {tradeDate}=holdings,P='releases/'+id+'/institution-flow.json';
 const doc={schema:'V935_CHIPS_INSTITUTION_RELEASE_V1',tradeDate,sourceSnapshotHash:snapshot,
   releaseId:id,productionReady:true,cohort:holdings.cohort,holders:holdings};
 const raw=Buffer.from(JSON.stringify(doc)),archive={schema:'V930_CHIPS_MANIFEST_V1',tradeDate,releaseId:id,sourceSnapshotHash:snapshot,
   verified:true,productionReady:true,releaseApproved:true,generatedAt,complete20DayCohort:holdings.cohort,
   files:{institution:{path:P,sha256:corrupt?'3'.repeat(64):digest(raw),bytes:raw.length}}};
 for(const [file,bytes] of [[P,raw],['archive/'+tradeDate+'/'+id+'.json',JSON.stringify(archive)]]){
  const filePath=path.join(root,file);
  await mkdir(path.dirname(filePath),{recursive:true});await writeFile(filePath,bytes);
 }
}
test('only an earlier distinct verified inventory period with stock overlap contributes percentage points',async()=>{
 const destination=await mkdtemp(path.join(tmpdir(),'tdcc-history-'));
 try{
  await seal(destination,baseline,'1'.repeat(20),'2026-12-02T09:00:00Z');
  await seal(destination,{...latest,tradeDate:'2026-12-04'},'2'.repeat(20),'2026-12-04T09:00:00Z');
  await seal(destination,{...baseline,tradeDate:'2026-12-03'},'3'.repeat(20),'2026-12-03T08:00:00Z',true);
  await seal(destination,{...baseline,tradeDate:'2026-12-03'},'4'.repeat(20),'2026-12-07T10:00:00Z');
  const previous=await findPriorHolders({destination,dates,current:latest});
  assert.equal(previous.tradeDate,'2026-12-02');
  assert.deepEqual(previous.rows,[baseline.rows[0]]);
  const parent={holders:{...latest,previous},tradeDate:latest.tradeDate,cohort:latest.cohort};
  const h=validateHolders(parent,{latest:latest.tradeDate,chipsDate:latest.tradeDate});
  assert.match(holderChangeSummary(h,'9001'),/11-27.*大戶 \+11.00 個百分點.*小額 -3.70 個百分點/);
  assert.equal(holderChanges(h,'9002'),null);
  assert.match(holderChangeSummary(h,'9002'),/尚無可比封存/);
  assert.equal(validateHolders({...parent,holders:{...parent.holders,previous:{...previous,dataDate:latest.dataDate}}},
    {latest:latest.tradeDate,chipsDate:latest.tradeDate}),null);
 }finally{await rm(destination,{recursive:true,force:true});}
});
