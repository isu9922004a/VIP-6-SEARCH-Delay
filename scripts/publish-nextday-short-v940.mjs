import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import life from '../main-force-lifeline-core-v97.js';
import lifecycle from '../strategy-low-base-lifecycle-v929.js';
import {normalizeNextDayArchive,makeNextDayHistoryLoader} from '../nextday-daytrade-archive-v1.mjs';
import {officialEligibilityUrls} from '../nextday-daytrade-eligibility-v1.mjs';
import {buildShortEligibility,scanNextDayShort,readNextDayShort,SHORT_RULE,SHORT_SCHEMA} from '../nextday-short-v940.mjs';

const readText=path=>readFile(path,'utf8'),read=async path=>JSON.parse(await readText(path));
const digest=text=>createHash('sha256').update(text).digest('hex');
const [market,index]=await Promise.all([read('data/market/latest.json'),read('data/index/TAIEX.json')]);
const date=life.latestSession(index.tradingCalendar);
const base='data/nextday-short';
const verifyMarket=lifecycle.verifyArchive;
if(market.tradeDateIso!==date)throw Error('最新完成日與行情日期不符；保留舊封存');
if(process.argv.includes('--verify')){
 const release=await read(base+'/latest.json');
 const scan=await readNextDayShort({market,release,date,readText,verifyMarket});
 console.log(JSON.stringify({date,verified:true,...scan.funnelStats,skippedPendingCount:scan.skippedPendingCount,candidates:scan.candidates.map(x=>x.code)}));
 process.exit(0);
}
const [manifestText,exclusions,liquidity]=await Promise.all([
 readText('data/research/manifest.json'),read('data/market/exclusions/'+date+'.json'),read('lifeline-liquidity-v97.json'),
]);
const quotes=await normalizeNextDayArchive({archive:market,date,liquidity,verifyArchive:async(...args)=>Boolean(await verifyMarket(...args))});
const sourceDirectory=process.argv[2];
const fetched=await Promise.all(Object.entries(officialEligibilityUrls(date)).map(async ([exchange,url])=>{
 let text;
 if(sourceDirectory)text=await readText(resolve(sourceDirectory,exchange.toLowerCase()+'.txt'));
 else{
  let reason;
  for(let attempt=0;attempt<3;attempt++){
   try{
    const result=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25000)});
    if(!result.ok)throw Error('HTTP '+result.status);
    text=await result.text();break;
   }catch(e){reason=e;}
  }
  if(typeof text!=='string')throw Error(exchange+' 官方盤後資格無法讀取',{cause:reason});
 }
 return [exchange,JSON.parse(text),{url,sha256:digest(text)}];
}));
const sources=Object.fromEntries(fetched.map(([exchange,,receipt])=>[exchange,receipt]));
const eligibility=buildShortEligibility({date,quotes,exclusions,sources:Object.fromEntries(fetched.map(([exchange,doc])=>[exchange,doc]))});
const scan=await scanNextDayShort({date,quotes,eligibility,loadVerifiedBars:makeNextDayHistoryLoader({manifest:JSON.parse(manifestText),archive:market,date,readText,digest})});
const raw=JSON.stringify({schema:SHORT_SCHEMA,marketSha256:market.contentSha256,historyManifestSha256:digest(manifestText),sources,scan})+'\n';
const contentSha256=digest(raw),path=base+'/archive/'+date+'-'+contentSha256+'.json';
const release={date,rule:SHORT_RULE,path,contentSha256,marketSha256:market.contentSha256};
await readNextDayShort({market,release,date,verifyMarket,readText:async key=>{if(key!==path)throw Error('Unexpected archive');return raw;}});
await mkdir(base+'/archive',{recursive:true});
await writeFile(path,raw);
await writeFile(base+'/latest.tmp',JSON.stringify(release)+'\n');
await rename(base+'/latest.tmp',base+'/latest.json');
console.log(JSON.stringify({date,...scan.funnelStats,skippedPendingCount:scan.skippedPendingCount,candidates:scan.candidates.map(x=>[x.code,x.signal])}));
