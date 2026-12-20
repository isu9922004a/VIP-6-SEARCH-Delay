import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import release from '../version-v50.js';
import {selectChipsPublicationSession,selectChipsSession} from './v935-chips-session.mjs';
import {independentWebRankDigest,validateWebStrategyRank,webStrategyArchiveDigest} from '../web-strategy-rank-archive-v932.mjs';

const sha=raw=>createHash('sha256').update(raw).digest('hex');
export function verifyPrimaryReceipt(raw,receipt,identity){
 if(!raw||independentWebRankDigest(receipt,identity)!==sha(raw))return null;
 let rank;try{rank=JSON.parse(raw);}catch{return null;}
 if(!validateWebStrategyRank(rank,identity)||!['failed','pending','deferred','unparsed'].every(k=>rank.coverage[k]===0))return null;
 return {rank,zeroConfirmed:rank.complete&&rank.formal===0};
}
export function planPrimaryRank({strategy,market,index,calendar,historyBytes,now=new Date()}){
 const wait=reason=>({action:'WAIT',reason});
 if(![1,3,4].includes(strategy))throw Error('Invalid primary strategy');
 let session,history;
 try{session=selectChipsPublicationSession({market,index,calendar,now});history=JSON.parse(historyBytes);}
 catch{return wait('OFFICIAL_SESSION_PENDING');}
 if(!session.eligible)return wait(session.reason);
 if(history?.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||history.verified!==true||history.date!==session.date||
    history.snapshotContentSha256!==market.contentSha256||history.universe!==market.rows?.length)
  return wait('OFFICIAL_HISTORY_PENDING');
 return {action:'READY',identity:{strategy,date:session.date,version:release.webRankArchiveVersion??release.displayCode,
  snapshotHash:market.contentSha256,historyManifestHash:sha(historyBytes),universe:history.universe}};
}

export function verifyFourthRankAggregate(raw,manifest,identity){
 if(identity.strategy!==4||!raw||webStrategyArchiveDigest(manifest,identity)!==sha(raw))return null;
 let rank;try{rank=JSON.parse(raw);}catch{return null;}
 if(!validateWebStrategyRank(rank,identity)||!['failed','pending','deferred','unparsed'].every(k=>rank.coverage[k]===0))return null;
 return {date:identity.date,complete:rank.complete,unavailable:rank.unavailable};
}

// This is a redundant trigger skip only. It does not publish or promote a
// partial board to complete, and never alters the ordinary #4 producer.
export function verifyRedundantFourthRankPush({raw,manifest,market,index,calendar,historyBytes,now=new Date()}){
 try{
  if(selectChipsSession({market,index,calendar,now}).reason!=='OUTSIDE_COMPLETED_SESSION_WINDOW')return null;
  const ready=planPrimaryRank({strategy:4,market,index,calendar,historyBytes,now});
  return ready.action==='READY'?verifyFourthRankAggregate(raw,manifest,ready.identity):null;
 }catch{return null;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const read=async p=>JSON.parse(await readFile(p,'utf8'));
 const readOptional=async p=>readFile(p).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
 const strategy=Number(process.argv[2]);
 const [market,index,calendar,historyBytes]=await Promise.all([
  read('data/market/latest.json'),read('data/index/TAIEX.json'),read('data/market/research-calendar.json'),readFile('data/research/manifest.json')]);
 const ready=planPrimaryRank({strategy,market,index,calendar,historyBytes});
 if(strategy===4){
  const stem=ready.identity&&'data/web-strategy-ranks/'+ready.identity.date;
  const [raw,proof]=stem?await Promise.all([readOptional(stem+'/strategy-4.json'),readOptional(stem+'/manifest.json')]):[];
  let manifest;try{manifest=JSON.parse(proof);}catch{}
  const skip=process.env.GITHUB_EVENT_NAME==='push'&&verifyRedundantFourthRankPush({raw,manifest,market,index,calendar,historyBytes});
  console.log(skip?'REDUNDANT '+skip.date+' complete='+skip.complete+' unavailable='+skip.unavailable:'STRICT');
 }
 else if(ready.action!=='READY')console.log(ready.action);
 else{
  const stem='data/web-strategy-ranks/'+ready.identity.date+'/manual-strategy-'+strategy;
  const [raw,proof]=await Promise.all([readOptional(stem+'.json'),readOptional(stem+'.receipt.json')]);
  const existing=proof&&verifyPrimaryReceipt(raw,JSON.parse(proof),ready.identity);
  if(!existing||process.env.GITHUB_EVENT_NAME==='workflow_dispatch')console.log('SCAN '+stem);
  else console.log('CURRENT '+stem+' '+sha(raw)+' '+sha(proof));
 }
}
