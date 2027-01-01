// Checked research readout for the early-rise A/B study. No strategy gate or rank changes.
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const count=x=>Number.isSafeInteger(x)&&x>=0;
const rate=x=>x===null||Number.isFinite(x)&&x>=0&&x<=100;
const signed=x=>x===null||Number.isFinite(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x);
const sha=async obj=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(obj)))),x=>x.toString(16).padStart(2,'0')).join('');
export async function verifyBreakoutReference(reference,date){
 try{const {contentSha256,...body}=reference??{};return day(date)&&body.schema==='BREAKOUT_REFERENCE_V1'&&body.date===date&&hex(body.sourceHash)&&hex(contentSha256)&&Array.isArray(body.dates)&&body.dates.at(-1)===date&&Array.isArray(body.receipts)&&await sha(body)===contentSha256?contentSha256:null;}catch{return null;}
}
export async function verifyBreakoutAB(study,reference,date,marketHash){
 try{
  if(!study||!reference)return null;
  const {contentSha256,...body}=study,{contentSha256:refHash,...refBody}=reference;
  if(!day(date)||!hex(marketHash)||!hex(contentSha256)||!hex(refHash)||
    body.schema!=='BREAKOUT_AB_RESEARCH_V1'||(body.asOf??body.date)!==date||
    body.marketSha256!==marketHash||body.researchOnly!==true||body.entryBasis!=='NEXT_OPEN'||
    reference.schema!=='BREAKOUT_REFERENCE_V1'||reference.date!==date||
    body.referenceSha256!==refHash||body.sourceHash!==reference.sourceHash||
    await sha(body)!==contentSha256||await sha(refBody)!==refHash||
    body.cost?.feeEachSide!==0.001425||body.cost?.sellTax!==0.003||
    !Array.isArray(body.groups)||!body.groups.length||body.groups.length>80)return null;
  const seen=new Set();
  for(const g of body.groups){
   if(![5,8,11].includes(g.strategy)||typeof g.variant!=='string'||!/^[A-Za-z0-9_-]{1,70}$/.test(g.variant)||
     !count(g.signalCount)||seen.has(g.strategy+'|'+g.variant))return null;
   seen.add(g.strategy+'|'+g.variant);
   for(const k of ['t1','t3','t5','t10','t20']){
    const h=g.horizons?.[k];
    if(!h||!count(h.samples)||!count(h.breakoutSamples)||h.breakoutSamples>g.signalCount||
      !count(h.missing)||!count(h.immature)||h.samples>g.signalCount||
      !rate(h.netPositiveRate)||!rate(h.hit5PctRate)||!rate(h.failedBreakoutRate)||
      !['avgNetPct','medianNetPct','avgMaePct'].every(key=>signed(h[key]))||
      (h.samples===0?['netPositiveRate','avgNetPct','medianNetPct','avgMaePct','hit5PctRate'].some(key=>h[key]!==null):['netPositiveRate','avgNetPct','medianNetPct','avgMaePct','hit5PctRate'].some(key=>!Number.isFinite(h[key])))||
      (h.breakoutSamples===0?h.failedBreakoutRate!==null:!Number.isFinite(h.failedBreakoutRate)))return null;
   }
  }
  return study;
 }catch{return null;}
}
export const AB_HORIZONS=Object.freeze(['t1','t3','t5','t10']);
export const AB_STRATEGIES=Object.freeze({5:'⑤ 帶量突破月線',8:'⑧ 均線糾結突破',11:'⑪ 橫盤蓄勢'});
export const AB_VARIANTS=Object.freeze({baseline:'原版',trend:'月線上彎＋站上季線',close_confirm:'收盤突破前5日高點',candle_quality:'強收、短上影',breakout_quality:'收盤突破＋強收',cool:'離月線小於8%',no_chase:'隔日不追高',prior_failure:'排除近期跌回突破價',v958_clear:'原V9.58風險審查',all_filters:'全部指定濾網',market_regime:'大盤站上月線',atr_stop:'2倍ATR停損',atr_trailing:'ATR移動防守',launch:'蓄勢後收盤發動',launch_market_regime:'發動＋大盤站月線',launch_atr_stop:'發動＋ATR停損',launch_atr_trailing:'發動＋ATR移動防守'});
const pct=n=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(2)+'%':'—';
const rateText=n=>Number.isFinite(n)?n.toFixed(2)+'%':'—';
export function abMetricText(h){return h.samples+'筆｜淨勝率 '+rateText(h.netPositiveRate)+'｜平均 '+pct(h.avgNetPct)+'｜假突破 '+rateText(h.failedBreakoutRate)+'（'+h.breakoutSamples+'筆真突破）'+(h.samples<20?'（樣本不足）':'');}
export function breakoutABBotLines(study){
 if(!study)return ['起漲 A/B 研究：同日資料尚待核對，不列勝率。'];
 const lines=['起漲 A/B 研究｜扣除雙邊手續費與賣出證交稅','研究樣本與正式榜單分開；不足20筆不採為正式濾網。跌回前高比例只算可比較的真突破，不等於全體失敗率。'];
 for(const strategy of [5,8,11]){
  const groups=study.groups.filter(g=>g.strategy===strategy);
  if(!groups.length)continue;
  lines.push(AB_STRATEGIES[strategy]);
  const base=groups.find(g=>g.variant==='baseline'||g.variant==='BASELINE');
  if(base)lines.push('原版 T+5 '+abMetricText(base.horizons.t5));
  for(const v of strategy===5?['no_chase','v958_clear']:strategy===8?['close_confirm','no_chase','atr_trailing']:['launch']){const g=groups.find(g=>g.variant===v);if(g)lines.push((AB_VARIANTS[v]??v)+' T+5 '+abMetricText(g.horizons.t5));}
  // Do not rank a collection of exploratory results by hindsight in the Bot.
  lines.push('其他濾網逐項比較請看網頁；共 '+groups.length+' 組。');
 }
 return lines;
}
