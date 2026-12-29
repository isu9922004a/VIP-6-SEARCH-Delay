import {readFileSync,writeFileSync,mkdirSync,existsSync,appendFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {expectedCompletedDate,verifyPublishableSnapshot} from './update-market-snapshot.mjs';
import {beforeForecastDeadline} from '../forecast-deadline.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const paths={market:'data/market/latest.json',index:'data/index/TAIEX.json',research:'data/research/manifest.json',liquidity:'data/strategy-liquidity/latest.json',price:'data/price-check/latest.json',long:'data/long-history/latest.json',daily:'data/daily-changes/latest.json',context:'data/market-context/manifest.json',breadth:'data/postmarket-breadth/latest.json',institutional:'data/chips/manifest.json',kronos:'data/kronos/manifest.json',kronosFuture:'data/kronos-future/manifest.json',timesfm:'data/timesfm/manifest.json',aligned:'data/timesfm-kronos/manifest.json',chronos:'data/chronos/manifest.json',opening:'data/opening-forecast/manifest.json',course:'data/course-filters/latest.json',ai:'data/ai-screen/latest.json',quant:'data/consensus/latest.json',q10:'data/n-hook/latest.json',q11:'data/bollinger-squeeze/latest.json',q12:'data/high-flag/latest.json',daytrade:'data/nextday-daytrade/latest.json'};
const forecasts=new Set(['timesfm','aligned','chronos','opening','kronos','kronosFuture']);
const json=b=>JSON.parse(b);
const safeRead=(root,p)=>{try{return readFileSync(resolve(root,p));}catch{return null;}};
const isoDate=d=>d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6);
const session=x=>x?.tradeDateIso??x?.closeDate??x?.date??x?.asOf??x?.tradeDate??x?.source?.asOf??null;
const digest=x=>x?.snapshotHash??x?.snapshotContentSha256??x?.sourceSnapshotHash??x?.marketSha256??x?.source?.snapshotHash??x?.contentSha256??null;
export function publicationState({date,snapshotHash,expectedHistoryHash,local,live,previous,now=new Date(),job,target,isForecast=false,id}){
 const localDate=session(local?.data),liveDate=session(live?.data);
 const prev={lastSuccessDate:previous?.lastSuccessDate??liveDate??null};
 const good=(d)=>session(d)===date&&(id==='index'?d.completed===true:['kronos','kronosFuture'].includes(id)?(d.asOf===date&&!!(d.targetDate||d.targetDates?.[0])):digest(d)===snapshotHash)&&(!d.historyManifestHash||d.historyManifestHash===expectedHistoryHash)&&(!d.source?.historyManifestHash||d.source.historyManifestHash===expectedHistoryHash);
 if(!local||!good(local.data)){
  const state=job==='failure'||job==='cancelled'?'FAILED':'WAITING';
  return {...prev,state,reason:state==='FAILED'?'本次更新未完成，請查看 Actions 錯誤':'等待同日官方資料或來源核對',date:liveDate};
 }
 if(!live||!good(live.data)||live.sha!==local.sha)return {...prev,state:'PUBLISH_PENDING',reason:'資料已入庫，正式網站檔案尚未同步',date:liveDate,sha256:local.sha};
 const sameProof=previous?.sha256===live.sha&&previous?.publishedAt&&Number.isFinite(Date.parse(previous.publishedAt));
 const publishedAt=sameProof?previous.publishedAt:now.toISOString();
 if(isForecast&&(!target||!beforeForecastDeadline(target,new Date(publishedAt))))
  return {...prev,state:'WAITING',reason:'開盤前未取得正式發布證據；今天沒有可用的新預測，不作進場參考',date,sha256:live.sha};
 return {state:'PUBLISHED',reason:'正式網站檔案與同日入庫資料一致',date,lastSuccessDate:date,publishedAt,sha256:live.sha};
}
export async function audit(root='.',fetcher=fetch,now=new Date()){
 const m=json(safeRead(root,paths.market)),h=safeRead(root,paths.research),history=json(h);
 verifyPublishableSnapshot(m);
 const date=isoDate(expectedCompletedDate(m.marketCalendar,now)),snapshotHash=m.contentSha256;
 if(m.marketCalendar?.ready!==true||m.tradeDateIso!==date||history.verified!==true||history.date!==date||history.snapshotContentSha256!==snapshotHash)throw Error('Current official source is not verified');
 const calendar=json(safeRead(root,'data/kronos/calendar.json'));
 const target=calendar.verified===true&&calendar.historicalSnapshotHash===snapshotHash?calendar.dates.find(d=>d>date):null;
 const existing=safeRead(root,'data/postclose-status/latest.json'),old=existing?json(existing):null;
 const early=process.env.EARLY_PUBLICATION_PROOF&&safeRead(root,process.env.EARLY_PUBLICATION_PROOF);
 const earlyStatus=early?json(early):null;
 const jobs=JSON.parse(process.env.JOB_RESULTS||'{}'),features={};
 const base=process.env.RESEARCH_BROWSER_ORIGIN||'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
 const asRecord=(bytes)=>{try{return {data:json(bytes),sha:sha(bytes)}}catch{return null;}};
 await Promise.all(Object.entries(paths).map(async ([id,path])=>{
  const local=asRecord(safeRead(root,path));
  let live=null;
  try{
   const url=new URL(path,base);url.searchParams.set('verified',String(+now));
   const res=await fetcher(url,{cache:'no-store',signal:AbortSignal.timeout(20000),redirect:'error'});
   if(res.ok)live=asRecord(Buffer.from(await res.arrayBuffer()));
  }catch{}
  features[id]=publicationState({date,snapshotHash,expectedHistoryHash:sha(h),local,live,previous:[old,earlyStatus].filter(x=>x?.date===date&&x.snapshotHash===snapshotHash).map(x=>x.features?.[id]).filter(x=>x?.sha256===live?.sha&&x.publishedAt).sort((a,b)=>a.publishedAt.localeCompare(b.publishedAt))[0]??(old?.date===date&&old.snapshotHash===snapshotHash?old.features?.[id]:null),now:new Date(),job:jobs[id]?.result,target,isForecast:forecasts.has(id),id});
 }));
 const checkedAt=new Date().toISOString();
 return {schema:'POSTCLOSE_STATUS_V1',date,snapshotHash,checkedAt,target,features:Object.fromEntries(Object.keys(paths).map(k=>[k,features[k]]))};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname)){
 const path='data/postclose-status/latest.json';
 if(process.argv.includes('--verify-source')){
  const p=json(readFileSync(path)),m=json(readFileSync(paths.market)),h=json(readFileSync(paths.research));
  if(p.date!==m.tradeDateIso||p.snapshotHash!==m.contentSha256||h.snapshotContentSha256!==p.snapshotHash)throw Error('Status audit source changed');
 }else{
  const result=await audit();
  mkdirSync('data/postclose-status',{recursive:true});
  const previous=existsSync(path)?json(readFileSync(path)):null;
  if(!previous||previous.date!==result.date||previous.snapshotHash!==result.snapshotHash||JSON.stringify(previous.features)!==JSON.stringify(result.features))writeFileSync(path,JSON.stringify(result)+'\n');
  console.log('POSTCLOSE_PUBLICATION '+JSON.stringify(result));
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'### 正式發布狀態\n'+Object.entries(result.features).map(([k,v])=>'- '+k+'：'+v.state+'｜'+v.reason+'｜'+(v.publishedAt??'無發布時間證據')).join('\n')+'\n');
 }
}
