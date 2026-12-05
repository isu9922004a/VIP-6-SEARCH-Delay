import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fetchInstitutionReceipt} from './v935-chips-source-retry.mjs';

export const exRightsSchema='V935_EXCHANGE_EX_RIGHTS_RESULTS_1';
const fields={
 TWSE:['資料日期','股票代號','股票名稱','除權息前收盤價','除權息參考價','權值+息值','權/息','漲停價格','跌停價格','開盤競價基準','減除股利參考價','詳細資料','最近一次申報資料 季別/日期','最近一次申報每股 (單位)淨值','最近一次申報每股 (單位)盈餘'],
 TPEX:['除權息日期','代號','名稱','除權息前收盤價','除權息參考價','權值','息值','權值+息值','權/息','漲停價','跌停價','開始交易基準價','減除股利參考價','現金股利','每仟股無償配股','現金增資股數','現金增資認購價','公開承銷股數','員工認購股數','原股東認購股數','按持股比例仟股認購']
};
const hash=/^[0-9a-f]{64}$/,codeRx=/^[A-Z0-9]{4,8}$/;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const flat=d=>d.replaceAll('-',''),roc=d=>Number(d.slice(0,4))-1911+d.slice(4).replaceAll('-','/');
function assertRange(start,end){
 assert.ok(day(start)&&day(end)&&start<=end&&Date.parse(end)-Date.parse(start)<=31*86400000,'除權息查詢日期範圍異常');
}
export function exRightsSource(market,start,end){
 assertRange(start,end);
 if(market==='TWSE')return 'https://www.twse.com.tw/rwd/zh/exRight/TWT49U?startDate='+flat(start)+'&endDate='+flat(end)+'&response=json';
 if(market==='TPEX')return 'https://www.tpex.org.tw/web/stock/exright/dailyquo/exDailyQ_result.php?l=zh-tw&o=json&d='+roc(start)+'&ed='+roc(end);
 throw Error('除權息來源市場無效');
}
export function parseExRights(doc,market,start,end){
 assertRange(start,end);
 assert.ok(Object.hasOwn(fields,market));
 assert.equal(String(doc?.stat).toLowerCase(),'ok','除權息回覆尚未核驗');
 let dataset;
 if(market==='TWSE'){
   assert.equal(doc.strDate,flat(start));assert.equal(doc.endDate,flat(end));dataset=doc;
 }else{
   assert.equal(doc.date,flat(start)+'~'+flat(end));assert.equal(doc.tables?.length,1);dataset=doc.tables[0];
   assert.equal(dataset.totalCount,dataset.data?.length,'除權息表筆數不一致');
 }
 assert.deepEqual(dataset.fields,fields[market],'除權息欄位規格異動');
 assert.ok(Array.isArray(dataset.data),'缺除權息結果列');
 const rows=[],seen=new Set();
 for(const row of dataset.data){
   assert.ok(Array.isArray(row)&&row.length===fields[market].length);
   const d=String(row[0]).trim().match(market==='TWSE'?/^(\d{2,3})年(\d\d)月(\d\d)日$/:/^(\d{2,3})\/(\d\d)\/(\d\d)$/);
   assert.ok(d,'除權息資料列日期無效');
   const date=(Number(d[1])+1911)+'-'+d[2]+'-'+d[3],code=String(row[1]).trim();
   assert.ok(day(date)&&date>=start&&date<=end&&codeRx.test(code),'除權息資料列超出已核驗範圍');
   const key=date+':'+code;assert.ok(!seen.has(key),'除權息事件重複');seen.add(key);rows.push([date,code]);
 }
 return rows.sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1]));
}
export async function fetchExRights({market,start,end,fetcher=fetch,evidenceDir}){
 const url=exRightsSource(market,start,end),r=await fetchInstitutionReceipt(url,{fetcher});
 assert.equal(r.status,200);
 const bytes=Buffer.from(await r.arrayBuffer());
 assert.ok(bytes.length>0&&bytes.length<=2_000_000);
 const rows=parseExRights(JSON.parse(bytes),market,start,end);
 const result={schema:exRightsSchema,market,start,end,url,sha256:createHash('sha256').update(bytes).digest('hex'),count:rows.length,rows};
 if(evidenceDir){
   await mkdir(evidenceDir,{recursive:true});await writeFile(path.join(evidenceDir,market+'-ex-rights-receipt.json'),JSON.stringify(result)+'\n');
 }
 return result;
}

export function queryExRightsWindow(receipt,{market,code,dates}={}){
 try{
  if(typeof code!=='string'||!codeRx.test(code)||!Array.isArray(dates)||!dates.length||
     !dates.every((d,i)=>day(d)&&(i===0||dates[i-1]<d))||receipt?.schema!==exRightsSchema||
     receipt.market!==market||receipt.start>dates[0]||receipt.end<dates.at(-1)||
     receipt.url!==exRightsSource(market,receipt.start,receipt.end)||!hash.test(receipt.sha256??'')||
     !Array.isArray(receipt.rows)||receipt.count!==receipt.rows.length)return null;
  const covered=new Set(),events=[];
  for(const row of receipt.rows){
    if(!Array.isArray(row)||row.length!==2)return null;
    const [d,key]=row,k=d+':'+key;
    if(!day(d)||d<receipt.start||d>receipt.end||typeof key!=='string'||!codeRx.test(key)||covered.has(k))return null;
    covered.add(k);if(key===code&&dates.includes(d))events.push(d);
  }
  return {status:events.length?'EX_RIGHTS_EVENTS':'NO_EX_RIGHTS_EVENTS',dates:events,scope:'EX_RIGHTS_ONLY',sha256:receipt.sha256};
 }catch{return null;}
}
