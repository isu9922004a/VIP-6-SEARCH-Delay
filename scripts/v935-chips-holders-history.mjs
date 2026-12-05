import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {isComparableHolderDate,validateHolders} from '../chips-holders-v935.mjs';

const digest=x=>createHash('sha256').update(x).digest('hex');
const day=/^\d{4}-\d{2}-\d{2}$/;
const release=/^[a-f0-9]{20}$/;
const hash=/^[a-f0-9]{64}$/;
const optional=async work=>{try{return await work();}catch(e){if(e.code==='ENOENT')return null;throw e;}};

export async function findPriorHolders({destination,dates,current}){
 const byCode=new Set(current.rows.map(r=>r[0]));
 const candidates=[];
 // Search only already approved daily archives. Keep distinct inventory periods,
 // not the same weekly numbers repeated under different market dates.
 for(const date of dates.slice(-20)){
   if(typeof date!=='string'||!day.test(date)||date>=current.tradeDate||
      Date.parse(current.dataDate)-Date.parse(date)>14*86400000)continue;
   const dir=path.join(destination,'archive',date);
   for(const file of (await optional(()=>readdir(dir)))??[]){
     const id=file.slice(0,-5);
     if(!file.endsWith('.json')||!release.test(id))continue;
     const receipt=JSON.parse(await readFile(path.join(dir,file),'utf8'));
     const entry=receipt.files?.institution;
     const asof=Date.parse(current.tradeDate+'T13:30:00+08:00');
     if(receipt.schema!=='V930_CHIPS_MANIFEST_V1'||receipt.tradeDate!==date||receipt.releaseId!==id||
        receipt.verified!==true||receipt.productionReady!==true||receipt.releaseApproved!==true||
        !hash.test(receipt.sourceSnapshotHash??'')||
        !Number.isFinite(Date.parse(receipt.generatedAt))||Date.parse(receipt.generatedAt)<Date.parse(date+'T13:30:00+08:00')||
        Date.parse(receipt.generatedAt)>asof||entry?.path!=='releases/'+id+'/institution-flow.json'||
        !hash.test(entry.sha256??'')||!Number.isSafeInteger(entry.bytes)||entry.bytes<=0||entry.bytes>2_000_000)continue;
     const raw=await optional(()=>readFile(path.join(destination,entry.path)));
     if(!raw||raw.length!==entry.bytes||digest(raw)!==entry.sha256)continue;
     const doc=JSON.parse(raw);
     if(doc.schema!=='V935_CHIPS_INSTITUTION_RELEASE_V1'||doc.releaseId!==id||doc.tradeDate!==date||
        doc.cohort!==receipt.complete20DayCohort||doc.sourceSnapshotHash!==receipt.sourceSnapshotHash||doc.productionReady!==true)continue;
     const h=validateHolders(doc,{latest:date,chipsDate:date});
     if(!h||!isComparableHolderDate(h.data.dataDate,current.dataDate))continue;
     const rows=[...h.rows.values()].filter(row=>byCode.has(row[0]));
     if(!rows.length)continue;
     candidates.push({dataDate:h.data.dataDate,tradeDate:date,sourceSha256:h.data.sha256,archiveSha256:entry.sha256,releaseId:id,rows,generatedAt:receipt.generatedAt});
   }
 }
 candidates.sort((a,b)=>b.dataDate.localeCompare(a.dataDate)||b.tradeDate.localeCompare(a.tradeDate)||Date.parse(b.generatedAt)-Date.parse(a.generatedAt)||a.releaseId.localeCompare(b.releaseId));
 if(!candidates.length)return null;
 const {generatedAt,...before}=candidates[0];return before;
}
