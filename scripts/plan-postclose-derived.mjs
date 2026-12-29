import {readFileSync,appendFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {expectedCompletedDate,verifyPublishableSnapshot} from './update-market-snapshot.mjs';
import {beforeForecastDeadline} from '../forecast-deadline.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const dateISO=d=>d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6);
export function planDerived({market,history,historyHash,calendar,index,price,longHistory,breadth,context,daily,quant,timesfm,aligned,chronos,opening,now=new Date()}){
 const result={current:false,expected:null,sourceReady:false,forecastOpen:false,price:false,long:false,breadth:false,context:false,daily:false,quant:false,timesfm:false,aligned:false,chronos:false,opening:false};
 if(market?.marketCalendar?.ready!==true)return {...result,reason:'官方交易日曆待核對'};
 const expected=dateISO(expectedCompletedDate(market.marketCalendar,now));
 result.expected=expected;
 if(market.tradeDateIso!==expected||market.marketCoverageReady!==true||history?.verified!==true||history.date!==expected||history.snapshotContentSha256!==market.contentSha256)
  return {...result,reason:'等待應更新日的官方行情與歷史資料'};
 const h=market.contentSha256;
 const same=(v,date=v?.date??v?.asOf??v?.source?.asOf)=>date===expected&&(v?.snapshotHash??v?.marketSha256??v?.source?.snapshotHash)===h;
 const historySame=v=>same(v)&&(v.historyManifestHash??v.source?.historyManifestHash)===historyHash;
 const priceReady=historySame(price),longReady=historySame(longHistory);
 const indexReady=index?.closeDate===expected&&index?.completed===true;
 const target=calendar?.verified===true&&calendar.historicalSnapshotHash===h?calendar.dates?.find(d=>d>expected):null;
 const forecastOpen=!!target&&beforeForecastDeadline(target,now);
 const tReady=historySame(timesfm),aReady=historySame(aligned)&&aligned.sealed===true&&aligned.pending?.length===0;
 const bReady=historySame(breadth);
 return {...result,current:true,sourceReady:true,forecastOpen,target,price:!priceReady,long:!longReady,breadth:indexReady&&!bReady,
  context:!same(context)||!priceReady||!bReady||!context?.wind?.TWSE||!context?.wind?.TPEX,
  daily:!same(daily)||!Array.isArray(daily?.strategies)||daily.strategies.some(x=>x.status==='PENDING'),quant:!same(quant),
  timesfm:forecastOpen&&indexReady&&!tReady,aligned:forecastOpen&&indexReady&&(!aReady||!tReady),
  chronos:forecastOpen&&indexReady&&!historySame(chronos),
  opening:forecastOpen&&indexReady&&!historySame(opening),reason:'官方來源已核對；只啟動需要的衍生任務'};
}
export function readPlan(root='.',now=new Date()){
 const read=p=>{try{return JSON.parse(readFileSync(resolve(root,p),'utf8'));}catch{return null;}};
 const raw=p=>{try{return readFileSync(resolve(root,p));}catch{return null;}};
 const market=read('data/market/latest.json');
 if(market?.marketCoverageReady===true)verifyPublishableSnapshot(market);
 const h=raw('data/research/manifest.json');
 const context=read('data/market-context/market.json'),daily=read('data/daily-changes/latest.json');
 return planDerived({market,history:read('data/research/manifest.json'),historyHash:h?sha(h):null,calendar:read('data/kronos/calendar.json'),index:read('data/index/TAIEX.json'),price:read('data/price-check/latest.json'),longHistory:read('data/long-history/latest.json'),breadth:read('data/postmarket-breadth/latest.json'),context,daily,quant:read('data/consensus/latest.json'),timesfm:read('data/timesfm/manifest.json'),aligned:read('data/timesfm-kronos/manifest.json'),chronos:read('data/chronos/manifest.json'),opening:read('data/opening-forecast/manifest.json'),now});
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname)){
 const plan=readPlan();console.log('POSTCLOSE_DERIVED_PLAN '+JSON.stringify(plan));
 const lines=Object.entries(plan).filter(([k,v])=>typeof v==='boolean'||k==='expected'||k==='target').map(([k,v])=>k+'='+String(v??'')).join('\n')+'\n';
 if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,lines);
 if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'### 衍生資料更新規劃\n```json\n'+JSON.stringify(plan,null,2)+'\n```\n');
}
