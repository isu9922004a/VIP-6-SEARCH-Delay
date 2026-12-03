import {expectedSession,read,summarize,taipei} from './core.mjs';

const fixed=n=>n.toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});
const decimal=s=>typeof s==='string'&&/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s)?Number(s.replaceAll(',','')):NaN;
export function officialMarketAmount(payload,date,close){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||payload?.stat!=='OK'||!Array.isArray(payload.fields)||!Array.isArray(payload.data))return null;
 const dateCol=payload.fields.indexOf('日期'),amountCol=payload.fields.indexOf('成交金額'),closeCol=payload.fields.indexOf('發行量加權股價指數');
 if([dateCol,amountCol,closeCol].some(i=>i<0))return null;
 const [y,month,day]=date.split('-'),roc=(Number(y)-1911)+'/'+month+'/'+day;
 const rows=payload.data.filter(row=>Array.isArray(row)&&row[dateCol]===roc);
 if(rows.length!==1||decimal(rows[0][closeCol])!==close)return null;
 const amount=decimal(rows[0][amountCol]);
 return Number.isSafeInteger(amount)&&amount>0?amount:null;
}
async function marketTurnoverText(date,close,fetcher=(url,options)=>globalThis.fetch(url,options)){
 const missing='上市成交金額：同日資料尚未核驗。';
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return missing;
 try{
  const url='https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?response=json&date='+date.replaceAll('-','');
  const reply=await fetcher(url,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(3000)});
  if(!reply.ok)return missing;
  const amount=officialMarketAmount(await reply.json(),date,close);
  return amount===null?missing:'上市成交金額：'+fixed(amount/1e8)+' 億元（證交所）';
 }catch{return missing;}
}

export function officialStockBreadth(payload,date){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||payload?.stat!=='OK'||payload.date!==date.replaceAll('-','')||!Array.isArray(payload.tables))return null;
 const tables=payload.tables.filter(t=>t?.title==='漲跌證券數合計');
 if(tables.length!==1)return null;
 const {fields,data}=tables[0];
 if(!Array.isArray(fields)||!Array.isArray(data))return null;
 const type=fields.indexOf('類型'),stocks=fields.indexOf('股票');
 if(type<0||stocks<0)return null;
 const get=label=>{
  const rows=data.filter(row=>Array.isArray(row)&&row[type]===label);
  const value=rows[0]?.[stocks];
  if(rows.length!==1||typeof value!=='string')return NaN;
  const parts=value.match(/^([\d,]+)(?:\(([\d,]+)\))?$/);
  if(!parts)return NaN;
  const count=decimal(parts[1]),limit=parts[2]===undefined?0:decimal(parts[2]);
  return Number.isSafeInteger(count)&&Number.isSafeInteger(limit)&&limit<=count?count:NaN;
 };
 const up=get('上漲(漲停)'),down=get('下跌(跌停)'),flat=get('持平');
 return [up,down,flat].every(Number.isSafeInteger)&&up+down+flat>0?{up,down,flat}:null;
}

async function officialStockBreadthText(date,change,fetcher=(url,options)=>globalThis.fetch(url,options)){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
 try{
  const url='https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?type=MS&response=json&date='+date.replaceAll('-','');
  const reply=await fetcher(url,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(3000)});
  if(!reply.ok)return null;
  const c=officialStockBreadth(await reply.json(),date);
  return !c?null:'上市股票（證交所）：上漲 '+c.up+'／下跌 '+c.down+'／持平 '+c.flat+(change>0&&c.down>c.up?'｜指數上漲，但下跌家數較多。':'');
 }catch{return null;}
}


// Run only on the verified current Taiwan session. Scheduled briefs are atomic:
 // index, listed-market turnover, and TWSE stock breadth must all be confirmed.
export async function marketBrief({date,now,fetcher,turnoverFetcher,breadthFetcher,archiveFetcher}){
 const t=taipei(now);
 if(t.date!==date||t.minute<15*60)return null;
 try{
  const {data:index}=await read('data/index/TAIEX.json',fetcher);
  if(expectedSession(index,now)!==date||index.closeDate!==date||
     index.symbol!=='TAIEX'||index.instrumentType!=='TAIEX'||index.market!=='TWSE_INDEX'||
     index.priceAdjustment?.basis!=='OFFICIAL_INDEX_LEVEL'||index.priceAdjustment?.verified!==true||
     !/^[a-f0-9]{64}$/i.test(index.sourceReceipt?.sha256??''))return null;
  const r=summarize(index,date,'TAIEX');
  const [directTurnover,directBreadth,archive]=await Promise.all([
   marketTurnoverText(date,r.close,turnoverFetcher),officialStockBreadthText(date,r.change,breadthFetcher),
   archivedTwseMarketFacts(index,date,now,archiveFetcher)
  ]);
  const turnover=directTurnover.endsWith(' 億元（證交所）')?directTurnover:archive?'上市成交金額：'+fixed(archive.turnover/1e8)+' 億元（證交所封存）':null;
  const append=archive?.breadth;
  const breadth=directBreadth||(append?'上市股票（證交所封存）：上漲 '+append.up+'／下跌 '+append.down+'／持平 '+append.flat+(r.change>0&&append.down>append.up?'｜指數上漲，但下跌家數較多。':''):null);
  if(!breadth||!turnover)return null;
  return ['🔔 盤後快報｜'+date,'臺灣加權指數 '+fixed(r.close)+' 點（'+(r.change>=0?'+':'')+fixed(r.change)+' 點／'+(r.pct>=0?'+':'')+r.pct.toFixed(2)+'%）',
   turnover,breadth,'這則是大盤快報；六套完整榜單核驗後另發。'].join('\n');
 }catch{return null;}
}


const shaHex=/^[a-f0-9]{64}$/;
export function parseArchivedTwseMarketFacts(data,index,date,now){
 const bits=data?.breadth,archiveTime=Date.parse(data?.publishedAt);
 if(data?.schema!=='TELEGRAM_TWSE_MARKET_FACTS_V1'||data.date!==date||data.scope!=='TWSE_STOCKS'||
    data.indexReceiptSha256!==index?.sourceReceipt?.sha256||!shaHex.test(data.indexReceiptSha256||'')||
    !shaHex.test(data.fmtqikSha256||'')||!shaHex.test(data.miIndexSha256||'')||
    data.close!==index.close||!Number.isFinite(archiveTime)||archiveTime<Date.parse(date+'T15:00:00+08:00')||archiveTime>+now||
    !Number.isSafeInteger(data.turnover)||data.turnover<=0||
    ![bits?.up,bits?.down,bits?.flat].every(n=>Number.isSafeInteger(n)&&n>=0)||bits.up+bits.down+bits.flat<=0)return null;
 return {turnover:data.turnover,breadth:{up:bits.up,down:bits.down,flat:bits.flat}};
}
async function archivedTwseMarketFacts(index,date,now,fetcher=(url,options)=>globalThis.fetch(url,options)){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
 try{
  const url='https://raw.githubusercontent.com/isu9922004a/VIP-6-SEARCH-Delay/main/data/postmarket-brief/'+date+'.json';
  const result=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(3000),headers:{Accept:'application/json'}});
  if(!result.ok)return null;
  const raw=await result.text();
  if(raw.length>8192)return null;
  return parseArchivedTwseMarketFacts(JSON.parse(raw),index,date,now);
 }catch{return null;}
}
