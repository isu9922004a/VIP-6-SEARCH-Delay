// Recover original response bytes from a prior verified run, not from a new
// source. The current official historical archive's exact digest is mandatory.
import fs from 'node:fs/promises';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import {sourceUrl} from './build-official-research-history.mjs';
import {MAX_TURNOVER_RECEIPT_BYTES,loadTurnoverReceipt,stashTurnoverReceipt,retainTurnoverReceipts} from './official-turnover-receipts.mjs';

const datePattern=/^\d{4}-\d{2}-\d{2}$/;
const digestPattern=/^[a-f0-9]{64}$/;
export async function restoreTurnoverArtifact({dates,archiveDir,cacheDir,artifactDir=null,fallbackCacheDir=null,fsApi=fs}){
 if(!Array.isArray(dates)||dates.some((d,i)=>!datePattern.test(d)||(i&&d<=dates[i-1])))throw Error('Unverified dates');
 const recent=dates.slice(-20);
 const result={checked:0,missing:0,restored:0};
 // Never search for a future date or copy an arbitrary file into the cache.
 for(const date of recent)for(const market of ['TWSE','TPEX']){
  let archive;
  try {
   const raw=await fsApi.readFile(path.join(archiveDir,market+'-'+date+'.json.gz'));
   archive=JSON.parse(gunzipSync(raw,{maxOutputLength:MAX_TURNOVER_RECEIPT_BYTES}));
  }catch{continue;}
  if(archive?.schema!=='OFFICIAL_MARKET_DAY_V1'||archive.market!==market||archive.date!==date||
     archive.source!==sourceUrl(market,date)||!digestPattern.test(archive.sourceSha256||''))continue;
  result.checked++;
  const request={market,date,sha:archive.sourceSha256};
  if(await loadTurnoverReceipt(cacheDir,request,{fsApi}))continue;
  const cached=await loadTurnoverReceipt(fallbackCacheDir,request,{fsApi});
  if(cached&&await stashTurnoverReceipt(cacheDir,{...request,bytes:cached},{fsApi})){
    result.restored++;continue;
  }
  if(artifactDir){
   try{
    const file=path.join(artifactDir,'turnover-audit',date+'-'+market+'.raw');
    const st=await fsApi.lstat(file);
    if(st.isFile()&&st.size>0&&st.size<=MAX_TURNOVER_RECEIPT_BYTES){
     const bytes=await fsApi.readFile(file);
     if(await stashTurnoverReceipt(cacheDir,{...request,bytes},{fsApi})){
      result.restored++;continue;
     }
    }
   }catch{/* No exact archived body; existing official audit will fetch or refuse. */}
  }
  result.missing++;
 }
 await retainTurnoverReceipts(cacheDir,dates,{fsApi});
 return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const calendar=JSON.parse(await fs.readFile('data/market/research-calendar.json','utf8'));
 const market=JSON.parse(await fs.readFile('data/market/latest.json','utf8'));
 if(calendar.verified!==true||calendar.sourceSnapshotDate!==market.tradeDateIso||
    calendar.sourceSnapshotHash!==market.contentSha256||calendar.dates?.at(-1)!==market.tradeDateIso)throw Error('Current official session identity mismatch');
 const args={dates:calendar.dates,archiveDir:'data/research/days',cacheDir:process.env.V935_TURNOVER_RECEIPT_CACHE,artifactDir:process.argv[2]||null,fallbackCacheDir:process.env.V935_PRIOR_TURNOVER_CACHE||null};
 const result=await restoreTurnoverArtifact(args);
 console.log(JSON.stringify(result));
 if(process.env.GITHUB_OUTPUT)await fs.appendFile(process.env.GITHUB_OUTPUT,'missing='+result.missing+'\n');
}
