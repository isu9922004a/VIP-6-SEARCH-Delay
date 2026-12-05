import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {falseBreakBoardSchema,outcomes} from '../chips-false-breakout-v935.mjs';
import {buildFalseBreakEvidence} from './v935-chips-false-breakout.mjs';
import {fetchExRights} from './v935-chips-ex-rights.mjs';
import {loadReferenceSnapshots,marketArchiveDigest} from './v935-chips-price-reference.mjs';
const manifestPath='data/research/manifest.json';
const parse=JSON.parse;
const read=async file=>{try{return await readFile(file);}catch(e){if(e.code==='ENOENT')return null;throw e;}};
function getPublishedManifest(date,snapshotSha){
 const revisions=execFileSync('git',['log','--format=%H','-40','--',manifestPath],{encoding:'utf8'}).trim().split('\n');
 for(const sha of revisions){
  if(!/^[0-9a-f]{40}$/.test(sha))continue;
  const raw=execFileSync('git',['show',sha+':'+manifestPath],{encoding:'utf8',maxBuffer:3e6});
  const m=parse(raw);
  if(m.date===date&&m.verified===true&&m.snapshotContentSha256===snapshotSha&&m.researchSessions?.at(-1)===date)return m;
 }
 return null;
}
export async function buildFalseBreakBoard({dates,market,inputs,stockMap,dir,previousManifestLoader=getPublishedManifest,fetcher=fetch}){
 const tradeDate=dates.at(-1),priorDate=dates.at(-2);
 assert.ok(dates.length>=6&&market.tradeDateIso===tradeDate);
 const snapshots=await loadReferenceSnapshots(dates.slice(-5));
 const base=snapshots.get(priorDate);
 const previousSha=base&&base.tradeDateIso===priorDate&&marketArchiveDigest(base)===base.contentSha256?base.contentSha256:null;
 const prior=previousSha?previousManifestLoader(priorDate,previousSha):null;
 const currentRaw=await read(manifestPath),current=currentRaw?parse(currentRaw):null;
 const ex=new Map();
 // No official receipt or independent history means no warning, not zero warnings.
 if(prior&&current?.date===tradeDate){
  for(const market of ['TWSE','TPEX']){
   ex.set(market,await fetchExRights({market,start:dates.at(-6),end:tradeDate,fetcher,evidenceDir:path.join(dir,'ex-rights-audit')}));
  }
 }
 const counts=Object.fromEntries(outcomes.map(x=>[x,0])),alerts=[];
 for(const {code,name,sector} of inputs){
   assert.match(code,/^\d{4}$/);const marketName=stockMap[code]?.market;
   const good=prior?.stocks?.[code]?.ready&&current?.stocks?.[code]?.ready;
   const [todayRaw,priorRaw]=good?await Promise.all([read('data/research/'+tradeDate+'/'+code+'.json'),read('data/research/'+priorDate+'/'+code+'.json')]):[];
   const e=todayRaw&&priorRaw?buildFalseBreakEvidence({code,market:marketName,tradeDate,priorDate,calendarDates:dates,
      today:{raw:todayRaw,manifest:current,snapshotSha:market.contentSha256},prior:{raw:priorRaw,manifest:prior,snapshotSha:previousSha}},
      {marketSnapshots:snapshots,exRightsReceipt:ex.get(marketName)}):{state:'ARCHIVE_UNVERIFIED'};
   assert.ok(outcomes.includes(e.state));counts[e.state]++;
   if(e.state==='WARNING')alerts.push({code,name,sector,todaySha:e.todaySha,priorSha:e.priorSha,exRightsSha:e.exRights.sha256,
     eventDate:e.eventDate,lifeDate:e.lifeDate,raw:e.raw,flags:e.originalRiskFlags});
 }
 return {schema:falseBreakBoardSchema,tradeDate,priorDate,cohort:inputs.length,counts,alerts};
}
