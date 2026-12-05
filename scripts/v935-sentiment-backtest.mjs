/* Audits genuine point-in-time score records; never backfills from the current cohort. */
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {modelVersion} from '../chips-sentiment-v935.mjs';
import {marketSameDaySeal,readHistoricalSentiment} from '../chips-sentiment-history-v935.mjs';

const minimum={1:60,5:20,10:10}, minBucketCount=10, horizons=[1,5,10];
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const round=n=>Math.round(n*10000)/10000;
const bands=['0–20','21–40','41–60','61–80','81–100'];

function asOfIndex(index){
 assert.equal(index?.instrumentType,'TAIEX');
 const date=index.closeDate,cal=index.tradingCalendar;
 assert.ok(iso(date)&&index.completed===true&&cal?.verified===true);
 const dates=cal.dates.filter(d=>d<=date);
 assert.ok(dates.length&&dates.at(-1)===date&&dates.every((d,i)=>iso(d)&&(!i||d>dates[i-1])));
 const closes=new Map();
 for(const row of index.dailySeries){
  assert.ok(dates.includes(row.date)&&Number.isFinite(row.close)&&row.close>0&&!closes.has(row.date));
  closes.set(row.date,row.close);
 }
 assert.equal(closes.get(date),index.close);
 return {dates,closes,date};
}

export async function auditHistoricalSentiment({index,loadFeature=readHistoricalSentiment,days=120}){
 const {dates,closes,date}=asOfIndex(index);
 assert.ok(Number.isInteger(days)&&days>=1&&days<=1000);
 const begin=Math.max(0,dates.length-days), rows=[];
 for(let i=begin;i<dates.length;i++){
   const anchor=dates[i],q=await loadFeature(anchor);
   const feature=q?.date===anchor&&Number.isInteger(q.score)&&q.score>=0&&q.score<=100&&marketSameDaySeal(anchor,q.seal)?q:null;
   const labels={};
   for(const h of horizons){
     const next=dates[i+h],a=closes.get(anchor),b=closes.get(next);
     labels[h]=!next?{state:'PENDING_OUTCOME'}:
       !a||!b?{state:'OFFICIAL_CLOSE_MISSING',date:next}:{state:'VERIFIED_OFFICIAL_CLOSE',date:next,percent:round(100*(b/a-1))};
   }
   rows.push({date:anchor,sessionIndex:i,score:feature?.score??null,sealedAt:feature?.seal??null,labels});
 }
 const sessions=Object.fromEntries(horizons.map(h=>{
   const paired=rows.filter(r=>r.score!==null&&r.labels[h].state==='VERIFIED_OFFICIAL_CLOSE');
   // Day-to-day signals overlap on longer horizons. Only fixed non-overlapping
   // calendar anchors are used for this diagnostic; no tuning or return claims.
   const independent=paired.filter(r=>r.sessionIndex%h===0);
   const buckets=bands.map((label,i)=>{
     const samples=independent.filter(r=>Math.min(4,Math.max(0,Math.ceil(r.score/20)-1))===i).map(r=>r.labels[h].percent);
     return {label,samples:samples.length,meanIndexChangePct:samples.length>=minBucketCount?round(mean(samples)):null};
   });
   return [h,{eligible:paired.length,nonOverlapping:independent.length,
    minimumSampleReached:independent.length>=minimum[h],minimum:minimum[h],
    pendingOutcomes:rows.filter(r=>r.score!==null&&r.labels[h].state==='PENDING_OUTCOME').length,
    unavailableOfficialClose:rows.filter(r=>r.score!==null&&r.labels[h].state==='OFFICIAL_CLOSE_MISSING').length,buckets}];
 }));
 return {schema:'V935_SENTIMENT_POINT_IN_TIME_AUDIT_1',model:modelVersion,through:date,requested:rows.length,
   verifiedFeatures:rows.filter(r=>r.score!==null).length,missingFeatures:rows.filter(r=>r.score===null).length,sessions,rows,
   performanceValidated:false,notes:'Historical index outcomes are not executable returns or win rates. No missing signal or outcome is imputed.'};
}

export function localArchiveFetch(dir){
 return async u=>{
   const rel=String(u).replace(/^\.\/data\/chips\//,'');
   assert.match(rel,/^[a-z0-9/-]+\.json$/);
   try{return new Response(await readFile(path.join(dir,rel)));}
   catch(e){if(e.code==='ENOENT')return new Response(null,{status:404});throw e;}
 };
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [dataDir='data/chips',output='/tmp/v935-sentiment-evidence.json',indexFile='data/index/TAIEX.json']=process.argv.slice(2);
 const index=JSON.parse(await readFile(indexFile,'utf8'));
 const result=await auditHistoricalSentiment({index,loadFeature:d=>readHistoricalSentiment(d,localArchiveFetch(dataDir))});
 await mkdir(path.dirname(output),{recursive:true});await writeFile(output,JSON.stringify(result,null,2)+'\n');
 const {rows,...summary}=result;console.log('V935_HISTORY_AUDIT '+JSON.stringify(summary));
}
