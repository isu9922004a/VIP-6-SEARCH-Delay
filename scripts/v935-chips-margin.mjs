import {fetchInstitutionReceipt} from './v935-chips-source-retry.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {creditSchema,creditSource,marginWarning} from '../chips-margin-v935.mjs';
const num=x=>/^(\d{1,3}(,\d{3})+|\d+)$/.test(String(x).trim())?Number(String(x).replaceAll(',','')):null;
const officialField={
 TWSE:['代號','名稱','買進','賣出','現金償還','前日餘額','今日餘額','次一營業日限額','買進','賣出','現券償還','前日餘額','今日餘額','次一營業日限額','資券互抵','註記'],
 TPEX:['代號','名稱','前資餘額(張)','資買','資賣','現償','資餘額','資屬證金','資使用率(%)','資限額','前券餘額(張)','券賣','券買','券償','券餘額','券屬證金','券使用率(%)','券限額','資券相抵(張)','備註']
};
export function parseOfficialMargin(doc,market,date){
 assert.ok(Object.hasOwn(officialField,market));
 assert.equal(doc?.date,date.replaceAll('-',''),'信用資料日期不符');
 assert.equal(String(doc.stat).toLowerCase(),'ok');
 const eligible=(doc.tables??[]).filter(t=>t.fields?.join('|')===officialField[market].join('|'));
 assert.equal(eligible.length,1,'信用交易欄位異動');const t=eligible[0];
 const roc=(Number(date.slice(0,4))-1911)+date.slice(4).replaceAll('-','/');
 if(market==='TWSE'){
   assert.deepEqual(t.groups?.slice(0,3),[{title:'股票',span:2},{title:'融資',span:6},{title:'融券',span:6}]);
   assert.ok(t.title.startsWith(roc.replace('/','年').replace('/','月')+'日 融資融券彙總'));
 }else{
   // TPEx also serves the abbreviated heading. Keep the exact two dates
   // and all 20 ordered column names mandatory for either report layout.
   assert.equal(t.date,roc);
   assert.ok(['上櫃股票融資融券餘額','融資融券餘額'].includes(t.title),'上櫃信用報表名稱不符');
 }
 const out=new Map(),seen=new Set(),idx=market==='TWSE'?[5,6,11,12]:[2,6,10,14];
 assert.ok(Array.isArray(t.data)&&t.data.length>0,'信用交易報告缺個股明細');
 for(const row of t.data){
   const code=String(row?.[0]??'').trim();if(!/^\d{4}$/.test(code))continue;
   assert.ok(row.length===officialField[market].length&&!seen.has(code),'信用資料欄位異常或重複股票');
   seen.add(code);
   const balances=idx.map(i=>num(row[i]));if(balances.every(n=>Number.isSafeInteger(n)&&n>=0))out.set(code,balances);
 }
 assert.ok(out.size>0,'沒有核驗後的股票信用資料');
 return out;
}
export class PendingOfficialMargin extends Error {
 constructor(market,date){super(`官方融資融券尚無可用明細：${market} ${date}`);this.name='PendingOfficialMargin';}
}
export async function marginForPublication(options,allowPending=false){
 try{return await assembleMargin(options);}
 catch(error){
   if(!allowPending||!(error instanceof PendingOfficialMargin))throw error;
   console.warn('V935_CREDIT_PENDING '+error.message);
   return null;
 }
}
export async function fetchMarginProof(f,date,market,dir){
 const url=creditSource(market,date);
 const raw=await fetchInstitutionReceipt(url,{fetcher:f,consume:async r=>{
  assert.equal(r.status,200,'官方信用資料 HTTP 異常');
  return Buffer.from(await r.arrayBuffer());
 }});
 assert.ok(raw.length>0&&raw.length<2_000_000,'信用資料檔案大小異常');
 const doc=JSON.parse(raw);
 if(/^很抱歉[，,]沒有符合條件的資料[。！!\s]*$/.test(doc?.stat??'')&&doc.date==null&&doc.tables==null)
   throw new PendingOfficialMargin(market,date);
 if(doc?.date===date.replaceAll('-','')&&String(doc.stat).toLowerCase()==='ok'&&
    Array.isArray(doc.tables)&&doc.tables.length===1&&doc.tables[0].fields?.join('|')===officialField[market].join('|')&&
    Array.isArray(doc.tables[0].data)&&doc.tables[0].data.length===0){
    // Let the same parser reject an invalid header even for an empty official table.
    try{parseOfficialMargin(doc,market,date);}
    catch(error){if(error.message==='信用交易報告缺個股明細')throw new PendingOfficialMargin(market,date);throw error;}
 }
 const rows=parseOfficialMargin(doc,market,date);
 const sha256=createHash('sha256').update(raw).digest('hex'),source={market,date,url,sha256,count:rows.size};
 if(dir){
  await fs.mkdir(dir,{recursive:true});
  const stem=path.join(dir,market+'-'+date);
  await fs.writeFile(stem+'.raw.json',raw);
  await fs.writeFile(stem+'.receipt.json',JSON.stringify(source)+'\n');
 }
 return {rows,source};
}
export async function assembleMargin({calendarDates,stocks,inputs,fetcher=fetch,evidenceDir}){
 const tradeDate=calendarDates?.at(-1),baseDate=calendarDates?.at(-6);
 assert.ok(baseDate<tradeDate&&calendarDates.slice(-6).every((d,i,a)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&(!i||a[i-1]<d)));
 const proofs=new Map();
 const checks=await Promise.allSettled(['TWSE','TPEX'].map(async m=>{
   // Do not burst multiple requests to one exchange.
   for(const date of [tradeDate,baseDate])proofs.set(m+date,await fetchMarginProof(fetcher,date,m,evidenceDir));
 }));
 const failures=checks.filter(x=>x.status==='rejected');
 if(failures.length)throw (failures.find(x=>!(x.reason instanceof PendingOfficialMargin))??failures[0]).reason;
 const rows=[],alerts=[];
 for(const {code,name,sector,raw} of inputs){
   const market=stocks[code]?.market;
   assert.ok(['TWSE','TPEX'].includes(market),'股票交易所不明');
   const today=proofs.get(market+tradeDate).rows.get(code),before=proofs.get(market+baseDate).rows.get(code);
   if(!today)continue;
   const row=[code,market,today[0],today[1],before?.[1]??null,today[2],today[3],before?.[3]??null];
   rows.push(row);
   if(marginWarning(row,raw))alerts.push({code,name,sector,return5:raw.return5,net:raw.net});
 }
 assert.ok(rows.length>0,'本期融資融券無法配對任何一檔');
 rows.sort((a,b)=>a[0].localeCompare(b[0]));
 return {schema:creditSchema,tradeDate,baseDate,cohort:inputs.length,
    sources:[...proofs.values()].map(r=>r.source).sort((a,b)=>a.market.localeCompare(b.market)||a.date.localeCompare(b.date)),rows,alerts};
}
