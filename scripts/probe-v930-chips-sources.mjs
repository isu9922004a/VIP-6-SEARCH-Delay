// Candidate source inspection only: never publishes data/chips or modifies main.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fetchInstitutionReceipt} from './v935-chips-source-retry.mjs';
const out=process.argv[2]||'/tmp/v930-chips-source';
const count=Number(process.argv[3]||1),optionalOldest=process.argv[4]==='--optional-oldest';
if(optionalOldest&&count!==21)throw Error('extra movement session requires exactly 21 trading days');
if(!Number.isInteger(count)||count<1||count>60)throw Error('days must be an integer 1..60');
const cal=JSON.parse(await fs.readFile('data/market/research-calendar.json','utf8'));
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const iso=/^\d{4}-\d{2}-\d{2}$/;
if(cal.verified!==true||!Array.isArray(cal.dates)||!cal.dates.length||cal.dates.some((d,i)=>!iso.test(d)||d>today||(i&&d<=cal.dates[i-1]))||cal.dates.at(-1)!==cal.sourceSnapshotDate)throw Error('verified trading calendar unavailable');
const days=cal.dates.slice(-count);
if(days.length!==count)throw Error('insufficient verified sessions');
await fs.mkdir(out,{recursive:true});
function dateMatches(value,day){
 const [y,m,d]=day.split('-'), roc=String(Number(y)-1911);
 const s=String(value??'').trim();
 const variants=[day,y+'/'+m+'/'+d,y+m+d,roc+'/'+m+'/'+d,roc+m+d,y+'年'+Number(m)+'月'+Number(d)+'日',roc+'年'+Number(m)+'月'+Number(d)+'日',y+'年'+m+'月'+d+'日',roc+'年'+m+'月'+d+'日'];
 return variants.includes(s)||variants.some(v=>v.includes('年')&&s.includes(v));
}
function tableInfo(doc){
 const tables=Array.isArray(doc.tables)?doc.tables:[doc];
 return tables.map(t=>({title:t.title??null,fields:t.fields??t.columns??null,rowCount:Array.isArray(t.data)?t.data.length:0,firstRowWidth:Array.isArray(t.data?.[0])?t.data[0].length:null})).filter(t=>t.rowCount>0);
}
// Reuse only historical, byte-exact official reports already bound to a prior
// verified production manifest. Today's reports are always requested anew.
const cache=process.env.V935_INSTITUTION_CACHE;
const prior=cache?await fs.readFile('data/chips/manifest.json','utf8').then(JSON.parse).catch(()=>null):null;
if(cache)await fs.mkdir(cache,{recursive:true});
async function readCached(key,market,date,source){
 if(!cache||date===days.at(-1)||prior?.schema!=='V930_CHIPS_MANIFEST_V1'||prior.verified!==true||
    prior.productionReady!==true||!(prior.tradeDate<days.at(-1))||!Array.isArray(prior.officialEvidence))return null;
 const evidence=prior.officialEvidence.filter(x=>x.market===market&&x.date===date&&x.url===source);
 if(evidence.length!==1||!/^[a-f0-9]{64}$/.test(evidence[0].sha256))return null;
 const bytes=await fs.readFile(path.join(cache,key+'.raw')).catch(()=>null);
 if(!bytes||crypto.createHash('sha256').update(bytes).digest('hex')!==evidence[0].sha256)return null;
 return {bytes,previous:evidence[0]};
}
const results=[];
for(const date of days){
 const sources={
  TWSE:'https://www.twse.com.tw/rwd/zh/fund/T86?date='+date.replaceAll('-','')+'&selectType=ALL&response=json',
  TPEX:'https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade?type=Daily&sect=EW&date='+encodeURIComponent(date.replaceAll('-','/'))+'&id=&response=json'
 };
 for(const [market,source] of Object.entries(sources)){
  const key=date+'-'+market, receipt={market,date,source,retrievedAt:new Date().toISOString(),verified:false};
  try{
   const cached=await readCached(key,market,date,source);
   let bytes;
   if(cached){
    bytes=cached.bytes;receipt.status=200;receipt.retrievedAt=cached.previous.retrievedAt;
    receipt.reusedVerifiedArchive=true;
   }else{
    const response=await fetchInstitutionReceipt(source,{
     timeoutMs:market==='TPEX'?55_000:30_000,
     consume:async response=>({status:response.status,ok:response.ok,bytes:Buffer.from(await response.arrayBuffer())}),
     onRetry:x=>console.warn('V935_INSTITUTION_SOURCE_RETRY '+JSON.stringify({market,date,...x}))
    });
    receipt.status=response.status;
    if(!response.ok)throw Error('HTTP '+response.status);
    bytes=response.bytes;
   }
   receipt.sha256=crypto.createHash('sha256').update(bytes).digest('hex');
   await fs.writeFile(path.join(out,key+'.raw'),bytes);
   const doc=JSON.parse(bytes.toString('utf8'));
   if(!doc||typeof doc!=='object'||Array.isArray(doc))throw Error('unexpected response object');
   receipt.responseKeys=Object.keys(doc);
   receipt.tables=tableInfo(doc);
   receipt.dateEvidence=[doc.date,doc.reportDate,doc.tradeDate,doc.title,...(Array.isArray(doc.tables)?doc.tables.flatMap(t=>[t.date,t.title]):[])].filter(v=>v!=null);
   if(!receipt.dateEvidence.some(v=>dateMatches(v,date)))throw Error('response date not independently confirmed');
   if(doc.stat&&doc.stat!=='OK'&&doc.stat!=='ok')throw Error('source status '+String(doc.stat));
   if(!receipt.tables.some(t=>Array.isArray(t.fields)&&t.rowCount>0&&t.firstRowWidth===t.fields.length))throw Error('no usable institutional table shape');
   receipt.verified=true;
   if(cache&&!cached)await fs.writeFile(path.join(cache,key+'.raw'),bytes);
  }catch(e){receipt.error=String(e.message||e);}
  await fs.writeFile(path.join(out,key+'.receipt.json'),JSON.stringify(receipt,null,2));
  results.push(receipt);
  console.log(JSON.stringify({market,date,status:receipt.status,verified:receipt.verified,error:receipt.error,tables:receipt.tables?.map(t=>({rowCount:t.rowCount,fields:t.fields}))}));
  if(!receipt.reusedVerifiedArchive)await new Promise(resolve=>setTimeout(resolve,2000));
 }
}
const dropOldest=optionalOldest&&results.some(r=>r.date===days[0]&&!r.verified);
const usedDays=dropOldest?days.slice(1):days;
const usedResults=dropOldest?results.filter(r=>r.date!==days[0]):results;
const complete=usedResults.length===usedDays.length*2&&usedResults.every(r=>r.verified);
if(dropOldest)console.warn('Oldest movement session unavailable; baseline 20 sessions still required: '+days[0]);
await fs.writeFile(path.join(out,'manifest.json'),JSON.stringify({schema:'V930_CHIPS_SOURCE_PROBE_V1',scope:'raw source and date/shape verification only; not a production dataset',calendarDate:cal.sourceSnapshotDate,dates:usedDays,complete,results:usedResults,optionalMovementSessionUnavailable:dropOldest?days[0]:null},null,2));
if(!complete)process.exitCode=1;
