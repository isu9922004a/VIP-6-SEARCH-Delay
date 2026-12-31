import {scannerCalendar} from '../calendar-coverage.mjs';
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import life from '../main-force-lifeline-core-v97.js';
import {verifyCurrentArchive} from '../verified-current-daytrade-market.mjs';
import officialTurnover from './update-lifeline-liquidity-v97.cjs';
import {normalizeNextDayArchive,makeNextDayHistoryLoader,pendingNextDayVolumeRevision,confirmNextDayVolumeRevision} from '../nextday-daytrade-archive-v1.mjs';
import {officialEligibilityUrls} from '../nextday-daytrade-eligibility-v1.mjs';
import {buildShortEligibility,improvesSameSessionShortScan,scanNextDayShort,readNextDayShort,SHORT_RULE,SHORT_SCHEMA} from '../nextday-short-v940.mjs';

const readText=path=>readFile(path,'utf8'),read=async path=>JSON.parse(await readText(path));
const digest=text=>createHash('sha256').update(text).digest('hex');
const [market,index]=await Promise.all([read('data/market/latest.json'),read('data/index/TAIEX.json')]);
const clock=new Date();
const date=life.latestSession(scannerCalendar(index.tradingCalendar,clock),clock);
const base='data/nextday-short';
const verifyMarket=(s,d)=>verifyCurrentArchive(s,d,{readText});
if(market.tradeDateIso!==date)throw Error('最新完成日與行情日期不符；保留舊封存');
if(process.argv.includes('--verify')||process.argv.includes('--verify-complete')){
 const release=await read(base+'/latest.json');
 const scan=await readNextDayShort({market,release,date,readText,verifyMarket});
 console.log(JSON.stringify({date,verified:true,...scan.funnelStats,skippedPendingCount:scan.skippedPendingCount,candidates:scan.candidates.map(x=>x.code)}));
 process.exit(process.argv.includes('--verify-complete')&&scan.skippedPendingCount>0?3:0);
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
const manifest=JSON.parse(manifestText);
const loadArchive=makeNextDayHistoryLoader({manifest,archive:market,date,readText,digest});
const volumeRevisions=[],freshByMarket=new Map();
async function readFinalTurnover(exchange){
 const d=date.replaceAll('-',exchange==='TWSE'?'':'/');
 const url=exchange==='TWSE'?'https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date='+d+'&type=ALLBUT0999':
  'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date='+d+'&type=EW&response=json';
 let reason;
 for(let attempt=0;attempt<3;attempt++){
  try{
   if(sourceDirectory){
    const text=await readText(resolve(sourceDirectory,exchange.toLowerCase()+'-turnover.txt'));
    return officialTurnover.parse(text,exchange,date);
   }
   const response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25_000)});
   if(!response.ok)throw Error('HTTP '+response.status);
   return officialTurnover.parse(await response.text(),exchange,date);
  }catch(error){reason=error;}
 }
 console.warn(exchange+' 官方量額複核失敗；維持待核驗。',reason?.message);
 return null;
}
async function loadVerifiedBars(q){
 const history=await loadArchive(q);
 if(!pendingNextDayVolumeRevision(history,q,date))return history;
 if(!freshByMarket.has(q.market))freshByMarket.set(q.market,readFinalTurnover(q.market));
 const result=confirmNextDayVolumeRevision({history,q,date,marketSha256:market.contentSha256,
  archivedReportSha256:manifest.stocks[q.code].sha256,fresh:await freshByMarket.get(q.market)});
 if(!result)return history;
 volumeRevisions.push(result.evidence);
 return result.history;
}
const scan=await scanNextDayShort({date,quotes,eligibility,loadVerifiedBars});
const previousRelease=await read(base+'/latest.json').catch(e=>{if(e.code==='ENOENT')return null;throw e;});
if(previousRelease?.date===date&&previousRelease.marketSha256===market.contentSha256){
 const previous=await readNextDayShort({market,release:previousRelease,date,readText,verifyMarket});
 if(!improvesSameSessionShortScan(previous,scan)){
  console.log('保留同日已驗證封存：此次未減少待核驗個股，或有新待核驗項目。');
  process.exit(0);
 }
}
const raw=JSON.stringify({schema:SHORT_SCHEMA,marketSha256:market.contentSha256,historyManifestSha256:digest(manifestText),sources,
 ...(volumeRevisions.length?{volumeRevisions}:{}),scan})+'\n';
const contentSha256=digest(raw),path=base+'/archive/'+date+'-'+contentSha256+'.json';
const release={date,rule:SHORT_RULE,path,contentSha256,marketSha256:market.contentSha256};
await readNextDayShort({market,release,date,verifyMarket,readText:async key=>{if(key!==path)throw Error('Unexpected archive');return raw;}});
await mkdir(base+'/archive',{recursive:true});
await writeFile(path,raw);
await writeFile(base+'/latest.tmp',JSON.stringify(release)+'\n');
await rename(base+'/latest.tmp',base+'/latest.json');
console.log(JSON.stringify({date,...scan.funnelStats,skippedPendingCount:scan.skippedPendingCount,candidates:scan.candidates.map(x=>[x.code,x.signal])}));
