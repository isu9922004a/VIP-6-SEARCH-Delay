import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {verifyMarketSnapshotCoverage} from './update-market-snapshot.mjs';

export const referenceEvidenceVersion='V935_CHIPS_OFFICIAL_CLOSE_REFERENCE_V1';
const hashRx=/^[0-9a-f]{64}$/;
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const cents4=x=>typeof x==='number'&&Number.isFinite(x)?Math.round(x*10000):null;
const digest=x=>createHash('sha256').update(x).digest('hex');

export function marketArchiveDigest(doc){
 const {generatedAt,contentSha256,note,exclusionStatus,...core}=doc;
 return digest(JSON.stringify(core));
}
export function verifyPriceReferences({snapshots,bars,code,market,dates}={}){
 try{
  if(!/^\d{4}$/.test(code)||!['TPEX','TWSE'].includes(market)||!(snapshots instanceof Map)||
     !Array.isArray(dates)||!dates.length||!dates.every((d,i)=>iso(d)&&(!i||dates[i-1]<d))||
     !Array.isArray(bars)||!bars.every((b,i)=>iso(b.date)&&(!i||bars[i-1].date<b.date)))return null;
  const start=bars.findIndex(b=>b.date===dates[0]);
  if(start<1||!dates.every((d,i)=>bars[start+i]?.date===d))return null;
  const results=[];
  for(const [i,date] of dates.entries()){
   const snapshot=snapshots.get(date),dateKey=date.replaceAll('-','');
   if(snapshot?.tradeDateIso!==date||snapshot.tradeDate!==dateKey||
      !Number.isFinite(Date.parse(snapshot.generatedAt))||Date.parse(snapshot.generatedAt)<Date.parse(date+'T13:30:00+08:00')||
      Date.parse(snapshot.generatedAt)>Date.parse(date+'T23:59:59.999+08:00')||!hashRx.test(snapshot.contentSha256??'')||marketArchiveDigest(snapshot)!==snapshot.contentSha256||
      verifyMarketSnapshotCoverage(snapshot).tradeDate!==dateKey)return null;
   const entries=snapshot.rows.filter(r=>r.code===code);
   if(entries.length!==1)return null;
   const q=entries[0],bar=bars[start+i],previous=bars[start+i-1];
   if(q.market!==market||q.quoteDate!==dateKey||q.volumeUnit!=='shares'||!(q.volume>0)||
      ['open','high','low','close'].some(k=>q[k]!==bar[k])||
      !Number.isFinite(previous.close)||previous.close<=0)return null;
   const change=cents4(q.change),close=cents4(q.close),prev=cents4(previous.close);
   if(change===null||q.pct===null||!Number.isFinite(q.pct)||close-change<=0)return null;
   const reference=close-change;
   results.push({date,previousClose:prev/10000,officialReference:reference/10000,
     changed:reference!==prev,sourceSnapshotHash:snapshot.contentSha256});
  }
  return {schema:referenceEvidenceVersion,market,code,rows:results,
    status:results.some(r=>r.changed)?'DISCONTINUITY':'ALIGNED',
    scope:'REPORTED_CHANGE_REFERENCE_ONLY',volumeCompared:false};
 }catch{return null;}
}
export async function loadReferenceSnapshots(dates,dir='data/market/archive'){
 if(!Array.isArray(dates)||!dates.every(iso))throw Error('Invalid market archive date');
 const docs=await Promise.all([...new Set(dates)].map(async date=>{
  try{return [date,JSON.parse(await readFile(path.join(dir,date+'.json'),'utf8'))];}
  catch(err){if(err.code==='ENOENT')return [date,null];throw err;}
 }));
 return new Map(docs);
}
