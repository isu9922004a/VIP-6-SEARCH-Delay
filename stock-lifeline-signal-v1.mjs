// Presentation only: the existing K3–K0 lifecycle and official entry evidence.
// No formula, candidate, rank, score or trade changes. Only this completed session
// has a date-bound risk receipt; never assign today's eligibility to an older bar.
import {stockConclusion} from './price-window.mjs';
import {verifiedEducationBars} from './stock-education-v961.mjs';
import {loadEntryLight} from './stock-entry-hint-v964.mjs';
import {LIQUIDITY_V957} from './strategy-liquidity-v957.mjs';

const money=x=>x.toLocaleString('zh-TW',{maximumFractionDigits:2})+' 元';
const labels={LONG:'做多確認',WAIT:'等待確認',SHORT:'轉空警戒',NONE:'尚無新的收盤轉折',PENDING:'資料待核對'};
const sameBar=(a,b)=>a&&b&&['date','open','high','low','close','volume'].every(k=>a[k]===b[k]);
const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;

// Request-local verified conclusion reuse. Only the genuine view returned
// here and the exact evidence objects are eligible; all other calls use
// the original strict verification path. The key is weak and never published.
const checkedViews=new WeakMap();
export function checkedLifePriceView(raw,proof,release){
 const view=stockConclusion(raw,proof,release);
 if(view.state==='RESEARCH_ONLY'){
  checkedViews.set(view,{raw,proof,release,bars:raw.canonicalBars.slice(-26).map(({date,open,high,low,close,volume})=>({date,open,high,low,close,volume})),
   sha:proof.sha256,date:raw.closeDate,code:raw.stock,market:raw.market,close:raw.close,
   actions:raw.corporateActions,sources:release.sources,ledger:release.sources[raw.market]});
 }
 return view;
}
function checkedLifeBars(view,raw,proof,release){
 const c=checkedViews.get(view),item=release?.records?.[raw?.stock];
 if(!c||c.raw!==raw||c.proof!==proof||c.release!==release||view.state!=='RESEARCH_ONLY'||
    view.date!==c.date||proof.sha256!==c.sha||proof.date!==c.date||proof.code!==c.code||proof.market!==c.market||
    raw.closeDate!==c.date||raw.stock!==c.code||raw.market!==c.market||raw.close!==c.close||
    release.date!==c.date||item?.market!==c.market||item.state!=='ALIGNED'||item.sha256!==c.sha||
    raw.corporateActions!==c.actions||release.sources!==c.sources||release.sources?.[c.market]!==c.ledger||
    raw.completed!==true||raw.isComplete!==true||raw.suspended||raw.volumeUnit!=='shares'||
    raw.corporateActionUnresolved||raw.priceAdjustmentConsistent===false||
    raw.priceAdjustment?.verified!==true||raw.priceAdjustment.basis!=='UNADJUSTED_OFFICIAL_OHLC'||
    release.sources?.[c.market]?.some(r=>r.rows.some(([,code])=>code===c.code))||
    raw.corporateActions?.some(e=>!e?.date||e.date>=c.bars[0].date&&e.date<=c.date)||
    !c.bars.every((b,i)=>sameBar(b,raw.canonicalBars?.[raw.canonicalBars.length-26+i])&&
     sameBar(b,raw.dailySeries?.[raw.dailySeries.length-26+i])))return null;
 return c.bars;
}
export function lifeLineSignal({raw,proof,release,life,light,view}={}){
 const date=raw?.closeDate,code=raw?.stock,market=raw?.market,close=raw?.close;
 const result=(state,reason,price=null,requiresLight=false)=>({
  state,date,code,market,close,label:labels[state],reason,price,
  marker:['LONG','WAIT','SHORT'].includes(state),requiresLight,
  eventId:life?.eventId??null
 });
 const pending=reason=>result('PENDING',reason);
 try{
  const checked=checkedLifeBars(view,raw,proof,release),b=checked||verifiedEducationBars(raw),item=release?.records?.[code];
  if(!b||proof?.ready===false||raw.dailySeries.length<63||!hex(proof.sha256)||proof.sha256!==item?.sha256||
    (!checked&&stockConclusion(raw,proof,release).state!=='RESEARCH_ONLY'))
   return pending('近26日官方價格基準尚未核對，暫不判定多空。');
  if(item.sameVolume!==true)return pending('成交股數尚未核對，暫不標示多空。');
  const z=b.at(-1),prev=b.at(-2),avg=mean(b.slice(-6,-1).map(x=>x.volume));
  if(z.volume<LIQUIDITY_V957.minTodayShares||avg<LIQUIDITY_V957.minPrior5AverageShares)return pending('成交量未達原波段流動性門檻，暫不標示多空。');
  if(!life||life.code!==code||life.date!==date||life.close!==close||
    !Array.isArray(life.bars)||life.bars.length<26||
    !life.bars.slice(-26).every((bar,i)=>sameBar(bar,b[i])))
   return pending('生命線與同日官方行情尚未對齊，暫不標示多空。');
  const e=life.event,line=life.line;
  if(!e||life.referenceOnly||e.referenceOnly)return result('NONE','目前沒有可用的新生命線轉折。');
  const k=['k3Date','k2Date','k1Date','k0Date'].map(key=>b.findIndex(x=>x.date===e[key]));
  // All four source candles are inside the independently checked 26-session
  // window; an older reference or a same-day K0 is not a pre-existing trade level.
  if(!['BULL','BEAR'].includes(e.side)||e.dataAsOf!==date||e.signalDate!==e.k0Date||
    e.eventId!==life.eventId||e.lifeLinePrice!==line||!Number.isFinite(line)||line<=0||
    e.lifecycleState!==life.lifecycleState||k[0]<0||!k.every((n,i)=>n===k[0]+i)||
    b[k[0]][e.side==='BULL'?'low':'high']!==line)
   return pending('形成生命線的四根 K 棒超出已核對價格範圍，暫不標示多空。');
  if(e.signalDate===date)return result('NONE','今天剛形成生命線，尚未有後續收盤轉折。');
  const transition=e.lastTransition?.transitionDate===date?e.lastTransition.currentState:null;
  const price=money(line);
  // A genuine first break or failed breakout is a defensive alert, not a
  // short order. Equality means failed BEAR breakout, not BULL support break.
  if(transition==='SUPPORT_BROKEN'&&e.side==='BULL'&&prev.close>=line&&close<line)
   return result('SHORT','收盤跌破生命線 '+price+'，原支撐失守，持股留意防守；不是放空指令。',line);
  if(transition==='BREAKOUT_FAILED'&&e.side==='BEAR'&&prev.close>line&&close<=line)
   return result('WAIT','突破後收盤回到 '+price+' 或以下，原突破未守住，先不追價。',line);
  const crossed=close>line&&prev.close<=line&&((e.side==='BEAR'&&transition==='BREAKOUT_INITIAL')||
   (e.side==='BULL'&&transition==='SUPPORT_RECLAIMED'));
  if(!crossed){
   if(e.side==='BEAR'&&prev.close<=line&&z.high>=line&&close<=line)
    return result('WAIT','盤中碰到生命線 '+price+'，但收盤沒站上，先不要追價。',line);
   // Intraday recovery isn't a completed breakdown.
   if(e.side==='BULL'&&prev.close>=line&&z.low<line&&close>=line)
    return result('WAIT','盤中跌破 '+price+' 後收回，尚不能認定已經守穩。',line);
   return result('NONE','沒有新的收盤突破或跌破，不重複標記。');
  }
  // A reclaimed support already had an invalidation and is not a fresh entry.
  if(e.side==='BULL')return result('WAIT','收盤站回 '+price+'，但原支撐曾失守，仍須重新確認。',line);
  const g=item.entryGuard,priorHigh=Math.max(...b.slice(-6,-1).map(x=>x.high));
  if(!g||g.close!==close||g.high!==z.high||g.priorHigh!==priorHigh||g.breakout!==(close>priorHigh)||
    typeof g.watch!=='boolean'||!Array.isArray(g.reasons)||g.watch!==(g.reasons.length>0))
   return result('WAIT','收盤站上 '+price+'，原防追高條件待核對，先不買。',line);
  if(g.watch||g.hot||g.redFlag||g.failedDefense)
   return result('WAIT','收盤站上 '+price+'，但'+(g.reasons?.[0]||'原風險條件尚未通過')+'，先不買。',line);
  // Original displayed wave confirmation uses a 1.2x previous-five-day volume
  // requirement. Requiring it here does not change the original strategy.
  if(!g.breakout||z.volume<avg*1.2)
   return result('WAIT','收盤站上 '+price+'，但前高或成交量尚未確認，先不買。',line);
  if(light?.state!=='GREEN')
   return result('WAIT','收盤站上 '+price+'，但原策略進場條件尚未確認，先不買。',line,light==null);
  return result('LONG','收盤站上 '+price+'、成交量跟上且原條件通過；隔日仍要確認，不直接追價。',line);
 }catch{return pending('同日生命線與價格證據待核對，暫不判定多空。');}
}

export async function loadLifeLineSignal(readText,{raw,proof,release,life,snapshotHash,view}={}){
 const result=lifeLineSignal({raw,proof,release,life,view});
 if(!result.requiresLight)return result;
 const light=await loadEntryLight(readText,{raw,proof,release,snapshotHash});
 return lifeLineSignal({raw,proof,release,life,light,view});
}

// Consumers must not draw a result on a different symbol, date, price or event.
export function signalMatchesLife(signal,life){
 return !!(signal&&life&&signal.code===life.code&&signal.date===life.date&&signal.close===life.close&&
  signal.eventId===life.eventId&&(!signal.marker||signal.price===life.line));
}
