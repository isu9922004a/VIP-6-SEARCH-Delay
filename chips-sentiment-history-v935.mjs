// Prior scores must come from that session's own immutable release, not today's cohort.
import {modelVersion,verifySentiment} from './chips-sentiment-v935.mjs';
export const historySchema='V935_SENTIMENT_DAY_RECEIPT_V1';
const dateRx=/^\d{4}-\d{2}-\d{2}$/,idRx=/^[0-9a-f]{20}$/,shaRx=/^[0-9a-f]{64}$/;
export function marketSameDaySeal(date,at){
 if(!dateRx.test(date??'')||typeof at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d\.\d{3}Z$/.test(at))return false;
 const raw=new Date(at);
 if(!Number.isFinite(raw.getTime())||raw.toISOString()!==at)return false;
 // Official market data only. A candidate recomputed on a later local day is not point-in-time evidence.
 const local=new Date(raw.getTime()+8*3600000).toISOString();
 return local.slice(0,10)===date&&local.slice(11,16)>='13:30';
}
export function validDayPointer(p,date){
 return p?.schema===historySchema&&p.model===modelVersion&&p.tradeDate===date&&
    idRx.test(p.releaseId??'')&&shaRx.test(p.manifestSha256??'')&&marketSameDaySeal(date,p.sealedAt);
}
async function read(fetcher,url,{sha256,bytes,maxBytes=600_000}={}){
 const r=await fetcher('./data/chips/'+url);
 if(!r?.ok)return null;
 const raw=await r.arrayBuffer();
 if(!raw.byteLength||raw.byteLength>maxBytes||(bytes!==undefined&&bytes!==raw.byteLength))return null;
 if(sha256){
   const actual=[...new Uint8Array(await crypto.subtle.digest('SHA-256',raw))].map(n=>n.toString(16).padStart(2,'0')).join('');
   if(actual!==sha256)return null;
 }
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
}
export async function readHistoricalSentiment(date,fetcher=fetch){
 if(!dateRx.test(date??''))return null;
 try{
  const p=await read(fetcher,'sentiment-history/'+date+'.json',{maxBytes:2000});
  if(!validDayPointer(p,date))return null;
  const m=await read(fetcher,'archive/'+date+'/'+p.releaseId+'.json',{sha256:p.manifestSha256});
  const e=m?.files?.institution;
  if(m?.schema!=='V930_CHIPS_MANIFEST_V1'||m.tradeDate!==date||m.releaseId!==p.releaseId||
     !m.verified||m.productionReady!==true||m.releaseApproved!==true||!shaRx.test(m.sourceSnapshotHash??'')||
     !marketSameDaySeal(date,m.generatedAt)||m.generatedAt>p.sealedAt||
     e?.path!=='releases/'+p.releaseId+'/institution-flow.json'||!shaRx.test(e.sha256??'')||
     !Number.isSafeInteger(e.bytes)||e.bytes<=0)return null;
  const d=await read(fetcher,e.path,e);
  if(d?.schema!=='V935_CHIPS_INSTITUTION_RELEASE_V1'||d.tradeDate!==date||d.releaseId!==m.releaseId||
     d.productionReady!==true||d.sourceSnapshotHash!==m.sourceSnapshotHash||d.cohort!==m.complete20DayCohort||
     !Array.isArray(d.dates)||d.dates.length!==20||!Array.isArray(m.historyDates)||m.historyDates.length!==20||
     d.dates.at(-1)!==date||d.dates.some((day,i)=>!dateRx.test(day??'')||day!==m.historyDates[i]||(i>0&&d.dates[i-1]>=day)))return null;
  const score=verifySentiment(d,m,{latest:date});
  return score?{date,score:score.score,components:score.components,cohort:score.raw.cohort,universe:score.raw.universe,seal:p.sealedAt}:null;
 }catch(_){return null;}
}
export async function readSentimentWindow(dates,latest,fetcher=fetch){
 if(!Array.isArray(dates)||dates.length!==20||dates.at(-1)!==latest||
    dates.some((d,i)=>!dateRx.test(d??'')||(i&&dates[i-1]>=d)))return null;
 const rows=dates.map(date=>({date,entry:null}));
 // At most four date lookups are outstanding; no per-stock archives are requested.
 let cursor=0;
 await Promise.all(Array.from({length:4},async()=>{
   while(cursor<rows.length){
    const row=rows[cursor++];
    row.entry=await readHistoricalSentiment(row.date,fetcher);
   }
 }));
 return rows;
}
export function compareSentimentWindow(today,rows){
 if(!Array.isArray(rows)||rows.length!==20||rows.at(-1)?.date!==today?.tradeDate)return null;
 const previous=rows.at(-2).entry,first=rows.at(-5).entry;
 const factors=previous?today.components.map((c,i)=>({label:c.label,delta:Math.round((c.score-previous.components[i].score)*100)/100}))
   .filter(x=>x.delta!==0).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)):null;
 return {previous,delta:previous?today.score-previous.score:null,factors,
   five:first&&rows.slice(-5,-1).every(x=>x.entry)?today.score-first.score:null};
}
