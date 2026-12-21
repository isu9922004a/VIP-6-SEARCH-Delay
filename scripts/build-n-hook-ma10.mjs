import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {evaluateStrategyLiquidity} from '../strategy-liquidity-v957.mjs';
export const SCHEMA='N_HOOK_MA10_V1';
const sha=x=>createHash('sha256').update(x).digest('hex');
const shaRx=/^[a-f0-9]{64}$/;
const codeRx=/^\d{4}$/;
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const value=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const marketId=x=>x==='TWSE'||x==='TPEX';
const ohlc=['open','high','low','close'];

export function evaluateMa10(raw,date,code,quote,sessions=raw?.expectedTradingDates){
 if(raw?.stock!==code||raw.closeDate!==date||raw.marketDate!==date||raw.completed!==true||raw.isComplete!==true||
    raw.dailySeriesMeta?.onlyCompletedBars!==true||raw.dailySeriesMeta.lastDate!==date||
    raw.officialArchiveEvidence?.schema!=='OFFICIAL_RESEARCH_ARCHIVE_V1'||raw.officialArchiveEvidence.stock!==code||
    raw.officialArchiveEvidence.date!==date||raw.officialArchiveEvidence.market!==quote.market||
    raw.priceAdjustment?.verified!==true||raw.priceAdjustment.basis!=='UNADJUSTED_OFFICIAL_OHLC'||
    raw.market!==quote.market||raw.close!==quote.close) return {reason:'ARCHIVE_MISMATCH'};
 const b=raw.dailySeries;
 if(!Array.isArray(b)||b.length<66)return {reason:'INSUFFICIENT_DAILY_BARS'};
 if(!b.every((x,i)=>iso(x?.date)&&(!i||b[i-1].date<x.date)&&ohlc.every(k=>value(x[k]))&&
      x.low<=Math.min(x.open,x.close)&&x.high>=Math.max(x.open,x.close)))return {reason:'INVALID_DAILY_BARS'};
 const t=b.length-1, now=b[t], prev=b[t-1];
 if(now.date!==date||ohlc.some(k=>now[k]!==quote[k]))return {reason:'QUOTE_MISMATCH'};
 const miss={candidate:null};
 const liq=evaluateStrategyLiquidity({date,code,market:quote.market,quote,report:raw,sessions,verified:true});
 if(liq.status==='DATA')return {reason:'LIQUIDITY_DATA_UNVERIFIED'};
 if(!liq.pass)return miss;
 if(now.close<=now.open||now.close<=prev.high)return miss;
 let p=t-6;
 for(let i=t-5;i<=t-2;i++)if(b[i].high>=b[p].high)p=i;
 const peak=b[p], prior=b.slice(p-10,p), pullback=b.slice(p+1,t);
 if(peak.close<1.05*Math.min(...prior.map(x=>x.close))||peak.close<=Math.max(...prior.map(x=>x.high))||
    Math.min(...pullback.map(x=>x.low))>peak.high*.98||pullback.some(x=>x.high>=peak.high)||now.high>=peak.high)return miss;
 const ma=i=>b.slice(i-9,i+1).reduce((s,x)=>s+x.close,0)/10;
 const m=ma(t), priorMa=ma(t-1);
 if(prev.low<priorMa*.99||prev.low>priorMa*1.01||pullback.some((x,j)=>x.close<ma(p+1+j))||
    now.close<=m||m<priorMa)return miss;
 return {candidate:{code,name:quote.name,market:quote.market,close:now.close,ma10:m,
   priorLow:prev.low,priorMa10:priorMa,priorHigh:prev.high,peakHigh:peak.high}};
}

export async function build({market,manifest,load,concurrency=24}){
 const {generatedAt,contentSha256,note,exclusionStatus,...core}=market||{};
 const date=market?.tradeDateIso;
 if(!iso(date)||market.tradeDate!==date.replaceAll('-','')||!market.marketCoverageReady||
    !shaRx.test(contentSha256)||sha(JSON.stringify(core))!==contentSha256||!Array.isArray(market.rows)||!market.rows.length||
    !market.rows.some(x=>x?.market==='TWSE')||!market.rows.some(x=>x?.market==='TPEX')||
    manifest?.schema!=='OFFICIAL_RESEARCH_MANIFEST_V1'||manifest.verified!==true||
    manifest.date!==date||manifest.snapshotContentSha256!==contentSha256||!manifest.stocks)throw Error('Market and research sources are not verified for the same date');
 const rows=[...market.rows].sort((a,b)=>String(a.code).localeCompare(String(b.code)));
 const seen=new Set();
 for(const q of rows){
  if(!codeRx.test(q.code)||!marketId(q.market)||typeof q.name!=='string'||!q.name.trim()||
     q.quoteDate!==market.tradeDate||seen.has(q.code))throw Error('Invalid market universe');
  seen.add(q.code);
 }
 const candidates=[], unavailableReasons={};
 let cursor=0,evaluated=0;
 const pending=reason=>{unavailableReasons[reason]=(unavailableReasons[reason]??0)+1;};
 await Promise.all(Array.from({length:Math.min(concurrency,rows.length)},async()=>{
  while(cursor<rows.length){
   const q=rows[cursor++], code=q.code, e=manifest.stocks[code];
   if(!e||e.ready!==true){pending('DAILY_ARCHIVE_NOT_READY');continue;}
   if(e.code!==code||e.path!==date+'/'+code+'.json'||e.market!==q.market||!shaRx.test(e.sha256)){
     pending('MANIFEST_ENTRY_MISMATCH');continue;
   }
   let bytes;
   try{bytes=await load(e.path);}
   catch{pending('ARCHIVE_UNAVAILABLE');continue;}
   if(sha(bytes)!==e.sha256){pending('ARCHIVE_DIGEST_MISMATCH');continue;}
   let raw;
   try{raw=JSON.parse(bytes);}catch{pending('INVALID_ARCHIVE_JSON');continue;}
   if(raw?.name!==e.name){pending('ARCHIVE_MISMATCH');continue;}
   const result=evaluateMa10(raw,date,code,q,manifest.researchSessions);
   if(result.reason){pending(result.reason);continue;}
   evaluated++;
   if(result.candidate)candidates.push(result.candidate);
  }
 }));
 if(!evaluated)throw Error('No verified stock was evaluated; will not publish an empty result');
 candidates.sort((a,b)=>a.code.localeCompare(b.code));
 return {schema:SCHEMA,asOf:date,marketSha256:contentSha256,universe:rows.length,evaluated,
   complete:evaluated===rows.length,unavailableReasons:Object.fromEntries(Object.entries(unavailableReasons).sort()),
   candidates,note:'僅供盤後研究，非買賣建議；此濾網不是沙拉官方公式，未經績效回測。'};
}

async function run(){
 const output=process.argv[3]||'data/n-hook/latest.json', data=process.argv[2]||'data';
 const remote=/^https:\/\//.test(data);
 const read=async p=>{
   if(!remote)return readFile(resolve(data,p));
   const u=new URL(p,data.endsWith('/')?data:data+'/');
   for(let i=0;i<3;i++){try{
     const r=await fetch(u,{signal:AbortSignal.timeout(20_000)});
     if(r.status===404)throw new TypeError('missing file');
     if(!r.ok)throw Error(String(r.status));
     return Buffer.from(await r.arrayBuffer());
   }catch(e){if(e.message==='missing file'||i===2)throw e;}}
 };
 const market=JSON.parse(await read('market/latest.json')), manifest=JSON.parse(await read('research/manifest.json'));
 const board=await build({market,manifest,load:p=>read('research/'+p)});
 try{
  const prev=JSON.parse(await readFile(output));
  if(prev.schema===SCHEMA&&(prev.asOf>board.asOf||
   prev.asOf===board.asOf&&prev.marketSha256===board.marketSha256&&prev.evaluated>board.evaluated))
   throw Error('Refusing to overwrite a newer or more complete board');
 }catch(e){if(e.code!=='ENOENT')throw e;}
 await mkdir(dirname(output),{recursive:true});
 await writeFile(output+'.tmp',JSON.stringify(board,null,2)+'\n');
 await rename(output+'.tmp',output);
 console.log(board.asOf+': '+board.evaluated+'/'+board.universe+', '+board.candidates.length+' hits, '+JSON.stringify(board.unavailableReasons));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await run();

