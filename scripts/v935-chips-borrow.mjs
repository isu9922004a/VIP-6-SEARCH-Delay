import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {borrowSchema,borrowSource,borrowCatalog} from '../chips-borrow-v935.mjs';
import {fetchInstitutionReceipt} from './v935-chips-source-retry.mjs';
const fields=['股票代號','股票名稱','前日餘額','賣出','買進','現券','當日餘額','限額','前日餘額','當日賣出','當日還券','當日調整數額','當日餘額','次一營業日可借券賣出限額','備註'];
const num=x=>/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)$/.test(String(x).trim())?
  Number(String(x).replaceAll(',','')):null;
export function parseTpexBorrow(doc,date){
 assert.ok(borrowSource(date),'invalid borrowing date');
 assert.equal(doc?.date,date.replaceAll('-',''),'借券官方日期不符');
 assert.equal(String(doc?.stat).toLowerCase(),'ok');
 const matched=doc.tables?.filter(t=>t.title==='信用額度總量管制餘額表'&&t.fields?.join('|')===fields.join('|'));
 assert.equal(matched?.length,1,'借券官方欄位變動');
 const t=matched[0];
 assert.equal(t.date,(Number(date.slice(0,4))-1911)+date.slice(4).replaceAll('-','/'));
 assert.ok(t.data?.length&&t.data.length===t.totalCount,'官方表格筆數不完整');
 const result=new Map(),seen=new Set();
 for(const r of t.data){
  const code=String(r?.[0]??'').trim();
  if(!/^\d{4}$/.test(code))continue;
  assert.ok(r.length===fields.length&&!seen.has(code),'借券列格式不符或重複');
  seen.add(code);
  const [before,sold,returned,adjusted,balance]=r.slice(8,13).map(num);
  if([before,sold,returned,adjusted,balance].every(Number.isSafeInteger)&&
    [before,sold,returned,balance].every(n=>n>=0)&&before+sold-returned+adjusted===balance)
    result.set(code,[before,balance]);
 }
 assert.ok(result.size>0,'無可核驗的上櫃借券餘額');
 return result;
}
export async function assembleBorrow({tradeDate,stocks,inputs,fetcher=fetch}){
 const url=borrowSource(tradeDate);assert.ok(url);
 const eligible=inputs.filter(x=>stocks[x.code]?.market==='TPEX');
 assert.ok(eligible.length&&new Set(eligible.map(x=>x.code)).size===eligible.length);
 const res=await fetchInstitutionReceipt(url,{fetcher});assert.equal(res.status,200,'櫃買中心借券資料未公開');
 const bytes=Buffer.from(await res.arrayBuffer());assert.ok(bytes.length>0&&bytes.length<2_000_000);
 const official=parseTpexBorrow(JSON.parse(bytes),tradeDate);
 const rows=eligible.flatMap(({code})=>official.has(code)?[[code,...official.get(code)]]:[]).sort((a,b)=>a[0].localeCompare(b[0]));
 assert.ok(rows.length,'沒有可配對上櫃個股');
 return {schema:borrowSchema,market:'TPEX',unit:'shares',tradeDate,cohort:inputs.length,marketCohort:eligible.length,
   source:{url,catalog:borrowCatalog,sha256:createHash('sha256').update(bytes).digest('hex'),count:official.size},rows};
}
