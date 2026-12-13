// Presentation only. Keep the four-session watch separate from the longer market stage.
import {watchSummary} from './breakout-watch-v949.mjs';
import {pattern} from './stock-pattern-v951.mjs';

export function verifiedPattern(raw,date){
 try{
  if(raw?.closeDate!==date||raw?.completed!==true||raw?.isComplete!==true||
    raw?.dailySeriesMeta?.onlyCompletedBars!==true||raw?.officialArchiveEvidence?.date!==date||
    raw.officialArchiveEvidence.stock!==raw.stock||raw.volumeUnit!=='shares'||raw.priceAdjustment?.verified!==true||raw.priceAdjustment?.basis!=='UNADJUSTED_OFFICIAL_OHLC')return null;
  const p=pattern(raw.canonicalBars,date);
  if(!p||p.close!==raw.close)return null;
  return p;
 }catch{return null;}
}

export function verifiedStage(raw,date,analysis){
 try{
  const a=analysis.evaluate(raw);
  if(a?.state==='RESEARCH_ONLY'&&a.code===raw.stock&&a.date===date&&a.close===raw.close&&a.stageLabel)return a;
 }catch{}
 return null;
}

const pending='⚪ 資料不足，無法判定';
export function stockBreakout(p,stage){
 const w=watchSummary(p);
 if(w.level==='pending')return {title:pending,label:'突破狀態（資料不足）',detail:w.detail};
 if(w.level==='none'){
  const weak=stage==='BEAR'||stage==='FAILED';
  const bullish=['BULL_START','BULL_CONTINUE','HIGH_CONSOLIDATION','PULLBACK'].includes(stage);
  const title=weak?'🔴 尚未突破，留意續跌':bullish?'🔵 尚未突破，等待轉強':
   stage==='REBOUND'||stage==='RANGE'&&p.gap<0?'⚪ 尚未突破，等待止穩':
   stage==='RANGE'?'🔵 尚未突破，等待轉強':'⚪ 尚未突破，走勢待核驗';
  return {title,label:'突破狀態（尚未突破）',detail:'近 4 個交易日都沒有收盤突破前高，目前沒有假突破事件需要追蹤。',weak};
 }
 const risk={high:'高',medium:'中',low:'低'}[w.level]+'風險';
 const title=w.level==='low'?'🟢 突破站穩，假突破低風險':
  w.level==='high'?(p.watch.rejected?'🔴 盤中突破未守住，假突破高風險':'🔴 突破失守，假突破高風險'):
  p.watch.streak>=2?'🟡 已連兩天站穩，假突破中風險':'🟡 已突破，等待站穩';
 return {title,label:'假突破風險（'+risk+'）',detail:w.detail};
}

const price=x=>x.toLocaleString('zh-TW',{maximumFractionDigits:2})+' 元';
export function downside(close,{support,preparatory}={}){
 if(!Number.isFinite(support)||support<=0||support>=close)return '';
 const next=Number.isFinite(preparatory)&&preparatory>0&&preparatory<support?
  '，再留意 '+price(preparatory)+' 預備防線':'，留意支撐失守';
 return '先觀察 '+price(support)+' 支撐，若收盤跌破'+next+'。';
}

export const force=['下跌力道減弱，剛轉強','上漲力道比昨天強','上漲力道沒有繼續變強','下跌力道連兩天減弱','下跌力道比昨天弱','下跌力道還沒減弱'];

// Use the unrounded mean for direction. Only format the distance for display.
export function averageRisk(p,g,ma20,brokenLine){
 const delta=p.close-ma20;
 const strength=p.weakening?'力道比昨天弱':force[p.momentum];
 if(Math.abs(delta)<=Number.EPSILON*Math.max(p.close,ma20)*32)
  return '▸ 均價位置提醒：\n  收盤與 20 天平均價相同（乖離 0%），'+strength+'，留意後續收盤位置。';
 const distance=Math.abs(p.gap)||'不到 0.01';
 if(delta<0){
  const warning=p.failed||p.wick||g.risk.startsWith('距上方')||g.risk.startsWith('未列 S 級')?g.risk+'，':'';
  const broken=Number.isFinite(brokenLine)&&brokenLine>p.close?'收盤已跌破生命線 '+price(brokenLine)+'，且':'';
  return '▸ 要小心續弱：\n  '+broken+(broken?'低於 20 天平均價 ':'收盤比 20 天平均價低了 ')+distance+'%，'+warning+strength+'，留意續跌與回測風險。';
 }
 const reason=g.risk.replace(/，留意回落$/,'');
 const warning=reason.includes('追高')?reason:reason+'，追高要留意回落';
 return '▸ 要小心追高：\n  收盤比 20 天平均價高出 '+distance+'%，'+warning+'。';
}
