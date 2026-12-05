import {createHash} from 'node:crypto';
import {writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fetchInstitutionReceipt} from './v935-chips-source-retry.mjs';
import {holdersSchema,holdersSource,plausibleHolderDate} from '../chips-holders-v935.mjs';
const field='資料日期,證券代號,持股分級,人數,股數,占集保庫存數比例%';
const positiveText=/^\d+$/;
// The denominator is stated depository inventory, not issued shares; category 16 is an adjustment.
export function parseTdcc(raw,tradeDate,universe){
 const text=new TextDecoder('utf-8',{fatal:true}).decode(raw);
 assert.ok(/\r?\n$/.test(text),'集保 CSV 不完整');
 const [header,...lines]=text.trimEnd().split(/\r?\n/);
 assert.equal(header,field);
 let dataDate=null;
 const stockGroups=new Map();
 for(const line of lines){
   const col=line.split(',').map(x=>x.trim());
   assert.equal(col.length,6,'集保欄位格式異常');
   const [day,code,grade,holders,shares,ratio]=col;
   assert.match(day,/^\d{8}$/);
   const iso=day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6);
   if(!dataDate){assert.ok(plausibleHolderDate(iso,tradeDate),'集保資料日期未到或太舊');dataDate=iso;}
   assert.equal(iso,dataDate,'集保資料日期不一致');
   if(!universe.has(code))continue;
   const n=Number(grade),v=Number(shares);
   assert.ok(positiveText.test(grade)&&n>=1&&n<=17,'集保持股分級不符');
   assert.ok((n===16?/^-?\d+$/:positiveText).test(shares)&&Number.isSafeInteger(v)&&positiveText.test(holders),'集保股數格式不符');
   assert.match(ratio,/^-?\d+(?:\.\d+)?$/);
   if(!stockGroups.has(code))stockGroups.set(code,new Map());
   const g=stockGroups.get(code);assert.ok(!g.has(n),'個股級距重複');g.set(n,v);
 }
 assert.ok(dataDate);
 const rows=[];
 for(const [code,g] of stockGroups){
  if(g.size!==17||!(g.get(17)>0)||[...g].reduce((s,[k,v])=>k===17?s:k===16?s-v:s+v,0)!==g.get(17))continue;
  const large=[12,13,14,15].reduce((s,k)=>s+g.get(k),0),small=g.get(1),total=g.get(17);
  if(large+small<=total)rows.push([code,large,small,total]);
 }
 assert.ok(rows.length>0,'無完整集保庫存分級');
 rows.sort((a,b)=>a[0].localeCompare(b[0]));return {dataDate,rows};
}
export async function assembleHolders({tradeDate,inputs,evidenceDir,fetcher=fetch}){
 const r=await fetchInstitutionReceipt(holdersSource,{fetcher:(url,options)=>fetcher(url,{...options,headers:{...options.headers,Accept:'text/csv,application/octet-stream;q=0.9'},signal:AbortSignal.timeout(65000)})});
 assert.equal(r.status,200,'集保股權分散表尚未取得');
 const raw=Buffer.from(await r.arrayBuffer());
 assert.ok(raw.length>100&&raw.length<8_000_000,'集保資料檔案大小異常');
 const set=new Set(inputs.map(x=>x.code));assert.equal(set.size,inputs.length);
 const d={schema:holdersSchema,tradeDate,cohort:set.size,source:holdersSource,sha256:createHash('sha256').update(raw).digest('hex'),...parseTdcc(raw,tradeDate,set)};
 if(evidenceDir){
   await mkdir(evidenceDir,{recursive:true});
   // The dated audit digest and coverage are sufficient in CI; do not upload a second bulk mirror.
   const {rows,...receipt}=d;await writeFile(path.join(evidenceDir,'receipt.json'),JSON.stringify({...receipt,matched:rows.length})+'\n');
 }
 return d;
}
