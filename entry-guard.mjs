// Shared, completed-session evidence. Never infer the following open from the last close.
import {atrSummary} from './atr-risk.mjs';
import {breakoutWatch} from './breakout-watch-v949.mjs';

const positive = v => Number.isFinite(v) && v > 0;
const mean = values => values.reduce((v,x)=>v+x,0) / values.length;
export function evaluateEntry({close, high, priorHigh, hot=false, wick, volumeRatio, position,
  redFlag=false, failedDefense=false, requireBreakout=false}={}) {
  const reasons = [];
  const valid = [close,high,priorHigh].every(positive) && high >= close;
  const breakout = valid && close > priorHigh;
  if (!valid) reasons.push('日線資料待核');
  else if (!breakout && high >= priorHigh) reasons.push('觸及前高，收盤未站上');
  else if (!breakout && requireBreakout) reasons.push('尚未收盤突破');
  if (failedDefense) reasons.push('近期突破後曾失守');
  if (hot) reasons.push('短線過熱');
  if (wick >= .4 && volumeRatio >= 1.5) reasons.push('放量長上影');
  if (breakout && Number.isFinite(position) && position < .6) reasons.push('突破收盤偏弱');
  if (redFlag) reasons.push('交易限制名單');
  return {watch:reasons.length>0,reasons,breakout,priorHigh,close,high,hot,wick,position,volumeRatio,redFlag,failedDefense};
}

const round=v=>Math.round(v*10000)/10000;
export function atrFields(bars){
  const atr=atrSummary(bars.slice(-26));
  return {atr14:atr?round(atr.atr14):null,atrPct:atr?round(atr.atrPct):null};
}
export function entryFromBars(bars,options={}) {
  // Only volatility uses 26 sessions. The original entry rules still see 24.
  const rows = Array.isArray(bars) ? bars.slice(-24) : [];
  if (rows.length<6 || !rows.every((b,i)=>b && [b.open,b.high,b.low,b.close].every(positive) &&
    b.high>=Math.max(b.close,b.open) && b.low<=Math.min(b.close,b.open) &&
    Number.isFinite(b.volume) && b.volume>=0 && (!i || b.date>rows[i-1].date))) return evaluateEntry();
  const {open,high,low,close,volume} = rows.at(-1);
  const prior = rows.slice(-6,-1), avgVol = mean(prior.map(b=>b.volume));
  if (!positive(avgVol) || !positive(volume)) return evaluateEntry();
  const closes = rows.map(b=>b.close);
  const ma5=mean(closes.slice(-5)), ma20=mean(closes.slice(-20));
  const width = a => {
    const m=mean(a);
    return 2*Math.sqrt(mean(a.map(c=>(c-m)**2)));
  };
  let wide=false;
  if (rows.length>=21) {
    const band=width(closes.slice(-20));
    wide=band>0 && close>=ma20+band && band/ma20>width(closes.slice(-21,-1))/mean(closes.slice(-21,-1));
  }
  const hot=close/ma5>=1.07 || (rows.length>=20 && Math.round((close/ma20-1)*10000)>=1000) || wide;
  const entry=evaluateEntry({...options,close,high,priorHigh:Math.max(...prior.map(b=>b.high)),hot,
    wick:high>low?(high-Math.max(close,open))/(high-low):0,
    position:high>low?(close-low)/(high-low):0,volumeRatio:volume/avgVol,
    failedDefense:Boolean(breakoutWatch(rows)?.failed)});
  for(const key of ['wick','position','volumeRatio']) entry[key]=round(entry[key]);
  if (rows.length>=12) entry.previousBreak10=rows.at(-2).close>Math.max(...rows.slice(-12,-2).map(b=>b.high));
  return {...entry,...atrFields(options.skipAtr?[]:bars)};
}

export function openingCheck(entry,open) {
  if (!entry || ![entry.close,entry.priorHigh,open].every(positive) || typeof entry.watch!=='boolean' ||
      entry.breakout !== (entry.close>entry.priorHigh) || !Array.isArray(entry.reasons)) return null;
  const gapPct=100*(open-entry.close)/entry.close;
  const reasons=[];
  // Compare at price precision. Rounding a displayed percentage must not trigger the rule.
  if (open*100 >= entry.close*103 - 1e-8) reasons.push('開高達 3%，等拉回');
  if (entry.breakout && open<entry.priorHigh) reasons.push('開低失守前高，等站回');
  if (entry.watch) reasons.push(...(entry.reasons.length?entry.reasons:['原列觀察']));
  return {gapPct,reasons,watch:reasons.length>0,
    label:reasons.length ? '先觀望' : entry.breakout ? '等回測守穩' : '尚待型態確認'};
}
