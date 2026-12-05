// Read only the public website's date/hash-checked sources. Never send to Telegram
// or use credentials. This checks eligibility, not actual Cron delivery.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {getMarket,getWebStrategyRank,taipei} from '../telegram-bot/core.mjs';
import {collectDailyPush} from '../telegram-bot/worker.mjs';
import {createDataFetcher} from '../telegram-bot/transport-v930.mjs';

const timeoutFetch = (url, options) => fetch(url, {...options,signal:AbortSignal.timeout(20000)});
const realFetcher = () => createDataFetcher({}, {externalFetch:timeoutFetch});

export async function auditPublishedDaily({now=new Date(),fetcher=realFetcher(),
  loadMarket=getMarket,loadRank=getWebStrategyRank}={}){
  assert.ok(now instanceof Date&&Number.isFinite(now.valueOf()),'Invalid Cron time');
  const {date,minute}=taipei(now);
  const base={date,taipeiMinute:minute,cronDeliveryVerified:false};
  if(minute<18*60)return {...base,state:'BEFORE_PUSH_WINDOW',verifiedRanks:[],parts:0};
  const market=await loadMarket(fetcher,now,{includeDailyContext:true}).catch(()=>null);
  if(market?.date!==date)return {...base,state:'MARKET_NOT_READY',verifiedRanks:[],parts:0};
  const ranks=await Promise.all(Array.from({length:6},(_,i)=>
    loadRank(i+1,date,fetcher,{requireManifest:true}).catch(()=>null)));
  const verifiedRanks=ranks.flatMap((r,i)=>{
    const row=r?.dailyRank;
    return r?.ready===true&&row?.verified===true&&row.date===date&&row.strategy===i+1
      ? [{strategy:row.strategy,complete:row.complete,formal:row.formal,unavailable:row.unavailable}]:[];
  });
  const parts=await collectDailyPush({date,now,fetcher,loadMarket:async()=>market,
    loadStrategy:async n=>ranks[n-1]});
  return {...base,state:verifiedRanks.length<6?'RANKS_NOT_READY':!parts?'REPORT_CONTRACT_REJECTED':'READY_TO_SEND',
    verifiedRanks,parts:parts?.length??0};
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  const when=process.argv[2];
  if(when)assert.match(when,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/,'Pass an ISO UTC time');
  const result=await auditPublishedDaily({now:when?new Date(when):new Date()});
  console.log(JSON.stringify(result,null,2));
  if(result.state!=='READY_TO_SEND')process.exitCode=2;
}
