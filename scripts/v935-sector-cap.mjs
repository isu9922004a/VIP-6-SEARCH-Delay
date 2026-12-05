import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fetchInstitutionReceipt} from './v935-chips-source-retry.mjs';
import {sectorCapSchema,capRegistry} from '../chips-sector-cap-v935.mjs';

const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const shares='已發行普通股數或TDR原股發行股數';
const numeric=x=>/^\d+(?:\.\d+)?$/.test(String(x))?Number(x):null;
export function parseSectorCap(raw,market,date){
 assert.ok(iso(date)&&Object.hasOwn(capRegistry,market));
 const key=(Number(date.slice(0,4))-1911)+date.slice(5).replace('-','');
 assert.ok(Array.isArray(raw)&&raw.length>0);
 const listed=market==='TWSE',seen=new Set(),result=new Map();
 for(const r of raw){
   assert.equal(listed?r.出表日期:r.Date,key,market+' 公司市值資料並非同日');
   const code=String(listed?r.公司代號:r.SecuritiesCompanyCode),name=listed?r.公司簡稱:r.CompanyName;
   const count=numeric(listed?r[shares]:r.Capitals);
   if(!/^\d{4}$/.test(code))continue;
   assert.ok(!seen.has(code),'股數資料重複');seen.add(code);
   if(typeof name!=='string'||!name.trim()||!Number.isSafeInteger(count)||count<=0||/[-－]DR\b/i.test(name))continue;
   if(listed)result.set(code,{shares:count});
   else{
     const close=numeric(r.ClosePrice),official=numeric(r.MarketValue);
     if(close>0&&official>0&&Math.abs(count*close/1e6-official)<1)result.set(code,{shares:count,close});
   }
 }
 assert.ok(result.size>0,'沒有可核驗的資料列');
 return result;
}
export async function buildSectorCap({date,ledgers,fetcher=fetch}){
 const receipt=await Promise.all(Object.entries(capRegistry).map(async([market,s])=>{
   const response=await fetchInstitutionReceipt(s.url,{fetcher});
   assert.equal(response.status,200,'官方股數資料未取得');
   const body=Buffer.from(await response.arrayBuffer());assert.ok(body.length>0&&body.length<=3e6);
   const rows=parseSectorCap(JSON.parse(body),market,date);
   return {market,rows,meta:{...s,market,date,count:rows.size,sha256:createHash('sha256').update(body).digest('hex')}};
 }));
 const tables=new Map(receipt.map(x=>[x.market,x.rows]));
 const rows=ledgers.map(({sector:name,stocks})=>{
   assert.ok(stocks.length>0&&new Set(stocks.map(s=>s.code)).size===stocks.length);
   const pairs=[];
   for(const s of stocks){
     const f=tables.get(s.market)?.get(s.code),close=s.closes.at(-1);
     if(!f||!Number.isFinite(close)||close<=0||s.market==='TPEX'&&f.close!==close)continue;
     const valueTwd=Math.round(f.shares*close),net5=s.rows.slice(-5).reduce((n,r)=>n+r[3],0);
     if(Number.isSafeInteger(valueTwd)&&valueTwd>0&&Number.isFinite(net5))pairs.push({code:s.code,valueTwd,net5});
   }
   const ready=pairs.length===stocks.length&&pairs.length>=2;
   if(ready)pairs.sort((a,b)=>b.valueTwd-a.valueTwd||a.code.localeCompare(b.code));
   return {name,members:stocks.length,verified:pairs.length,largest:ready?pairs[0]:null,
     withoutNet5:ready?pairs.slice(1).reduce((sum,r)=>sum+r.net5,0):null};
 });
 return {schema:sectorCapSchema,tradeDate:date,cohort:rows.reduce((n,r)=>n+r.members,0),sources:receipt.map(x=>x.meta),rows};
}
