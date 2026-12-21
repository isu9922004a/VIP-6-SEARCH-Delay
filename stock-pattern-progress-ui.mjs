import {buildPatternConfirmationProgress,breakoutEvidence} from './pattern-confirmation-progress-v1.mjs?v=4';
import {postcloseContext} from './postclose-context-v955.mjs';

const loaded=new WeakMap();
async function readBoard(app){
 const cached=loaded.get(app);
 if(cached&&Date.now()-cached.at<60_000)return cached.task;
 if(typeof app?.fetch!=='function')return null;
 const read=async file=>{
  const response=await app.fetch(new URL('./data/'+file,import.meta.url),{cache:'no-cache',signal:AbortSignal.timeout(4500)});
  if(!response.ok)throw Error('盤後資料待核對');
  return response.json();
 };
 const task=Promise.all([read('market/latest.json'),read('n-hook/latest.json')]).catch(()=>null);
 const entry={at:Date.now(),task};
 loaded.set(app,entry);
 if(!await task&&loaded.get(app)===entry)loaded.delete(app);
 return task;
}

export function verifiedHookFromBoard(raw,board,market){
 const date=raw.closeDate;
 const quote=market?.rows?.find(q=>q?.code===raw.stock),bars=raw.canonicalBars;
 const matches=Array.isArray(board?.candidates)?board.candidates.filter(c=>c?.code===raw.stock):[];
 if(board?.schema!=='N_HOOK_MA10_V1'||board.asOf!==date||market?.tradeDateIso!==date||
    market?.marketCoverageReady!==true||!Array.isArray(market.rows)||board.universe!==market.rows.length||
    !Number.isSafeInteger(board.evaluated)||board.evaluated<1||board.evaluated>board.universe||
    board.complete!==(board.evaluated===board.universe)||board.candidates?.length>board.evaluated||
    !/^[a-f0-9]{64}$/.test(board.marketSha256)||board.marketSha256!==market.contentSha256||
    matches.length!==1||quote?.quoteDate!==date.replaceAll('-','')||quote.market!==raw.market||
    quote.volumeUnit!=='shares'||!Array.isArray(bars)||bars.length<7||
    !['open','close','high','low','volume'].every(k=>quote[k]===bars.at(-1)[k]))return null;
 const [hook]=matches,previous=bars.at(-2);
 if(hook.market!==raw.market||hook.close!==raw.close||
    hook.priorLow!==previous.low||hook.priorHigh!==previous.high||
    ![hook.priorLow,hook.priorHigh,hook.priorMa10,hook.peakHigh,hook.ma10].every(v=>Number.isFinite(v)&&v>0))return null;
 // Bind chart markers to the same completed candles behind the board. Do not rerun the selector.
 const peak=bars.slice(-7,-2).findLast(b=>b.high===hook.peakHigh);
 return {priorLow:hook.priorLow,priorHigh:hook.priorHigh,priorMa10:hook.priorMa10,
  peakHigh:hook.peakHigh,ma10:hook.ma10,period:10,priorDate:previous.date,peakDate:peak?.date};
}

function verifiedWindow(raw){
 const bars=raw?.canonicalBars,official=raw?.officialArchiveEvidence,calendar=raw?.tradingCalendar,date=raw?.closeDate;
 if(official?.schema!=='OFFICIAL_RESEARCH_ARCHIVE_V1'||official.stock!==raw.stock||official.market!==raw.market||
    official.date!==date||raw.completed!==true||raw.isComplete!==true||raw.suspended===true||
    raw.dailySeriesMeta?.onlyCompletedBars!==true||raw.dailySeriesMeta.lastDate!==date||raw.volumeUnit!=='shares'||
    raw.priceAdjustment?.verified!==true||raw.priceAdjustment.basis!=='UNADJUSTED_OFFICIAL_OHLC'||
    !Array.isArray(bars)||bars.length<6||bars.at(-1)?.date!==date||bars.at(-1)?.close!==raw.close||
    calendar?.verified!==true||!Array.isArray(calendar.dates))return null;
 const tail=bars.slice(-6),end=calendar.dates.indexOf(date);
 if(end<5||tail.some((bar,i)=>bar.date!==calendar.dates[end-5+i]||
   ![bar.close,bar.high,bar.low,bar.open,bar.volume].every(v=>Number.isFinite(v)&&v>0)))return null;
 return tail;
}

export async function patternProgress(app,raw,pattern){
 const tail=verifiedWindow(raw);
 if(!tail||!pattern)return buildPatternConfirmationProgress({dataVerified:false});
 const w=pattern.watch;
 const breakout=breakoutEvidence(w,{date:raw.closeDate,high:tail.at(-1).high,close:raw.close,priorHigh:Math.max(...tail.slice(0,-1).map(bar=>bar.high))});
 // Use date-keyed scope evidence from the verified archive only, never a current quote's scope for old bars.
 const days=raw.officialArchiveEvidence.sourceDays;
 const scopeFor=date=>{
  const matches=Array.isArray(days)?days.filter(day=>day?.date===date):[];
  const entry=matches[0];
  return matches.length===1 && entry.volumeScopeVerified===true &&
   /^[a-f0-9]{64}$/.test(entry.sourceSha256||'') ? entry.volumeScope : undefined;
 };
 const volumeScopes=tail.map(bar=>scopeFor(bar.date));
 const retestVolumeScopes=[scopeFor(raw.closeDate),scopeFor(breakout?.date)];
 const bundle=await readBoard(app);
 const hook=bundle?verifiedHookFromBoard(raw,bundle[1],bundle[0]):undefined;
 const view=buildPatternConfirmationProgress({dataVerified:true,date:raw.closeDate,close:raw.close,previousClose:tail.at(-2).close,
  dayVolume:tail.at(-1).volume,previousFiveVolumes:tail.slice(0,-1).map(b=>b.volume),volumeScopes,retestVolumeScopes,hook,breakout});
 if(hook)view.lines.push('收盤比對：當天 10 天均價 '+hook.ma10.toLocaleString('zh-TW',{maximumFractionDigits:2})+' 元。');
 const context=postcloseContext(raw,{rangeResearch:app?.ShitouStructureContext?.confirmationResearch?.(raw)});
 return {...view,context,code:raw.stock,market:raw.market,date:raw.closeDate,close:raw.close};
}
