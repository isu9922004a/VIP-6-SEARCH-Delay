// Short-lived transport optimization, never an alternative source of official evidence.
import fs from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
export const MAX_TURNOVER_RECEIPT_BYTES=4*1024*1024;
export const RECENT_TURNOVER_SESSIONS=24;
const datedName=/^(TWSE|TPEX)-(\d{4}-\d{2}-\d{2})\.json\.gz$/;
const fingerprint=bytes=>createHash('sha256').update(bytes).digest('hex');
function trustedKey(market,date,sha){
 const file=market+'-'+date+'.json.gz';
 return datedName.test(file)&&typeof sha==='string'&&/^[a-f0-9]{64}$/.test(sha)?file:null;
}
export async function retainTurnoverReceipts(dir,officialDates,{fsApi=fs}={}){
 if(!dir)return;
 const recent=new Set(officialDates.slice(-RECENT_TURNOVER_SESSIONS));
 try{
  for(const file of await fsApi.readdir(dir)){
   const m=file.match(datedName);
   if(m&&!recent.has(m[2]))await fsApi.rm(join(dir,file),{force:true});
  }
 }catch{/* A cold cache or storage failure cannot invalidate official data. */}
}
export async function stashTurnoverReceipt(dir,{market,date,sha,bytes},{fsApi=fs}={}){
 const key=trustedKey(market,date,sha);
 if(!dir||!key||!Buffer.isBuffer(bytes)||bytes.length===0||bytes.length>MAX_TURNOVER_RECEIPT_BYTES||
    fingerprint(bytes)!==sha)return false;
 const file=join(dir,key),temp=file+'.'+randomUUID()+'.tmp';
 try{
  const compressed=gzipSync(bytes);
  if(compressed.length>MAX_TURNOVER_RECEIPT_BYTES)return false;
  await fsApi.mkdir(dir,{recursive:true});
  await fsApi.writeFile(temp,compressed,{flag:'wx'});
  await fsApi.rename(temp,file);
  return true;
 }catch{return false;}
 finally{await fsApi.rm(temp,{force:true}).catch(()=>{});}
}
export async function loadTurnoverReceipt(dir,{market,date,sha},{fsApi=fs}={}){
 const key=trustedKey(market,date,sha);
 if(!dir||!key)return null;
 try{
  const file=join(dir,key),stats=await fsApi.lstat(file);
  if(!stats.isFile()||stats.size>MAX_TURNOVER_RECEIPT_BYTES)return null;
  const compressed=await fsApi.readFile(file);
  if(compressed.length>MAX_TURNOVER_RECEIPT_BYTES)return null;
  const bytes=gunzipSync(compressed,{maxOutputLength:MAX_TURNOVER_RECEIPT_BYTES});
  return bytes.length&&fingerprint(bytes)===sha?bytes:null;
 }catch{return null;}
}
