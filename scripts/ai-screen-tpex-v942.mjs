import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const SCHEMA='AI_SCREEN_TPEX_OFFICIAL_V942';
const zip=(x)=>createHash('sha256').update(x).digest('hex');
export const tpexOfficialUrl=date=>'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date='+date.replaceAll('-','/')+'&type=EW&response=json';
function number(value){
 const s=String(value??'').trim().replaceAll(',','');
 return /^\d+(?:\.\d+)?$/.test(s)?Number(s):NaN;
}
export function normalizeTpexAmount(rawBytes, snapshot) {
 const payload=JSON.parse(rawBytes), date=snapshot.tradeDateIso;
 const tables=payload?.tables?.filter(t=>Array.isArray(t.data)&&t.data.length>0)||[];
 const table=tables[0], fields=['代號','名稱','收盤','漲跌','開盤','最高','最低','均價','成交股數','成交金額(元)'];
 if(payload.stat!=='ok'||payload.date!==date.replaceAll('-','')||tables.length!==1||
    !fields.every((f,i)=>table.fields?.[i]===f))throw Error('櫃買正式成交值來源日期或欄位不符');
 const quotes=new Map(snapshot.rows.filter(r=>r.market==='TPEX').map(r=>[r.code,r]));
 const duplicate=new Set(), rows=new Map();
 for(const item of table.data){
  const code=item?.[0], q=quotes.get(code);
  if(!q)continue;
  if(rows.has(code)){duplicate.add(code);continue;}
  const close=number(item[2]),open=number(item[4]),high=number(item[5]),low=number(item[6]),volume=number(item[8]),value=number(item[9]);
  if(q.quoteDate!==payload.date||[close,open,high,low].some((v,i)=>v!==q[['close','open','high','low'][i]])||
      !Number.isSafeInteger(volume)||volume<=0||!Number.isSafeInteger(value)||value<=0||value/volume<low-.02||value/volume>high+.02)continue;
  rows.set(code,[code,volume,value]);
 }
 for(const code of duplicate)rows.delete(code);
 if(!rows.size)throw Error('無法對齊櫃買正式成交量和值');
 const entries=[...rows.values()].sort((a,b)=>a[0].localeCompare(b[0]));
 return {schema:SCHEMA,date,snapshotHash:snapshot.contentSha256,
   sourceUrl:tpexOfficialUrl(date),sourceSha256:zip(rawBytes),entriesSha256:zip(JSON.stringify(entries)),entries};
}
export async function overlayTpexAmount(quoteMap, snapshot, readPath) {
 let receipt;
 try {receipt=JSON.parse(await readFile(readPath,'utf8'));}
 catch(e){if(e.code==='ENOENT')return null;throw e;}
 const {date,sourceUrl,sourceSha256,entries}=receipt;
 if(receipt.schema!==SCHEMA||date!==snapshot.tradeDateIso||receipt.snapshotHash!==snapshot.contentSha256||
    sourceUrl!==tpexOfficialUrl(date)||!/^[0-9a-f]{64}$/.test(sourceSha256)||
    !Array.isArray(entries)||zip(JSON.stringify(entries))!==receipt.entriesSha256)return null;
 const changes=new Map();
 for(const entry of entries){
  if(!Array.isArray(entry)||entry.length!==3)throw Error('櫃買正式成交值補件格式錯誤');
  const [code,volume,value]=entry,q=quoteMap.get(code);
  if(q?.market!=='TPEX'||changes.has(code)||!Number.isSafeInteger(volume)||volume<=0||
     !Number.isSafeInteger(value)||value<=0||value/volume<q.low-.02||value/volume>q.high+.02)throw Error('櫃買正式成交值補件與日 K 不符');
  changes.set(code,{...q,volume,officialTradeValue:value,tradeValueSource:'OFFICIAL_REPORTED'});
 }
 for(const [code,q] of changes)quoteMap.set(code,q);
 return {date,sourceUrl,sourceSha256,matched:changes.size};
}
