import {breakoutWatch} from './breakout-watch-v949.mjs';
// V9.58: decision overlay only, no modification of base strategy scores.
// Uses same completed daily bars as V9.57; next session open is never inferred.
export const RISK_POLICY='POSTCLOSE_BREAKOUT_REVIEW_V958';
export const PRIORITIES=Object.freeze([3,6,8,9]);
const data=()=>({status:'DATA',reasons:['同日突破風險資料待核驗'],warnings:[],policy:RISK_POLICY});
const positive=x=>Number.isFinite(x)&&x>0;
export function evaluateBreakoutReview({date,quote,report,sessions,liquidity}={}){
 if(liquidity?.pass!==true||!quote||report?.stock!==quote.code||report.market!==quote.market||
    report.closeDate!==date||report.completed!==true||report.isComplete!==true||
    report.volumeUnit!=='shares'||report.dailySeriesMeta?.onlyCompletedBars!==true||
    report.priceAdjustment?.verified!==true||report.priceAdjustment?.basis!=='UNADJUSTED_OFFICIAL_OHLC')return data();
 const tail=sessions?.slice(-6),bars=report.dailySeries?.slice(-6);
 if(tail?.length!==6||bars?.length!==6||tail.at(-1)!==date||
    !bars.every((b,i)=>b.date===tail[i]&&['open','high','low','close'].every(k=>positive(b[k]))&&
     b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&Number.isSafeInteger(b.volume)&&b.volume>=0)||
    !['open','high','low','close','volume'].every(k=>bars.at(-1)[k]===quote[k]))return data();
 const last=bars.at(-1),prior=bars.slice(0,-1),level=Math.max(...prior.map(b=>b.high)),avg=prior.reduce((sum,b)=>sum+b.volume,0)/5;
 if(!(avg>0))return data();
 // Exchange daily change reference may reset after corporate actions. Do not
 // compare a discontinuous recent reference to an old unadjusted level.
 if(!Number.isFinite(quote.change)||Math.abs(last.close-quote.change-prior.at(-1).close)>0.011)
   return {...data(),reasons:['前日收盤與官方漲跌參考價有差異，需核對價格基準']};
 const range=last.high-last.low,upper=range>0?(last.high-Math.max(last.open,last.close))/range:0,
 closePos=range>0?(last.close-last.low)/range:1,ratio=last.volume/avg;
 const reasons=[],warnings=[];
 const watchBars=report.dailySeries?.slice(-24),watchDates=sessions?.slice(-24);
 if(watchBars?.length===24&&watchDates?.length===24&&watchBars.every((b,i)=>b.date===watchDates[i]&&['open','high','low','close'].every(k=>positive(b[k]))&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&Number.isSafeInteger(b.volume)&&b.volume>=0)){
   const watch=breakoutWatch(watchBars);
   if(watch?.failed)reasons.push('近3個交易日收盤跌破原突破價 '+watch.line+' 元，等待重新確認');
 }else warnings.push('較長突破追蹤資料不足，僅核對近5日風險');
 if(last.high>level&&last.close<=level)reasons.push('盤中越過前5日高點但收盤未站上，等待收盤確認');
 if(ratio>=1.5&&upper>=0.35&&closePos<=0.45)reasons.push('放量長上影且收盤偏弱，等待重新轉強');
 const long=report.dailySeries?.slice(-20),dates=sessions?.slice(-20);
 let gap20=null;
 if(long?.length===20&&dates?.length===20&&long.every((b,i)=>b.date===dates[i]&&positive(b.close))){
  const ma=long.reduce((a,b)=>a+b.close,0)/20;gap20=(last.close/ma-1)*100;
  if(gap20>=10)warnings.push('收盤高於20日均價10%以上，短線過熱觀察');
 }
 return {status:reasons.length?'WAIT':'CLEAR',policy:RISK_POLICY,reasons,warnings,
  metrics:{prior5High:level,volumeRatio:ratio,upperShadowFraction:upper,closePosition:closePos,ma20GapPct:gap20},
  priceBasis:'UNADJUSTED_OFFICIAL_OHLC',nextSession:'開盤較訊號日收盤高3%以上先不追；低於原突破價須重新站回。盤中資料未核驗，人工確認。'};
}
export function reviewEntry(artifact,code,strategy){
 if(!PRIORITIES.includes(Number(strategy)))return {status:'CLEAR',reasons:[],warnings:[]};
 if(artifact?.breakoutReviewPolicy!==RISK_POLICY)return data();
 const item=artifact.records?.[code]?.breakoutReviewV958;
 if(item?.policy!==RISK_POLICY||!['CLEAR','WAIT','DATA'].includes(item.status)||!Array.isArray(item.reasons)||!Array.isArray(item.warnings))return data();
 return item;
}
// A review decision is separate from liquidity and score; preserve row order.
export function partitionReview(rows,artifact,strategy,getCode=r=>r.code){
 const formal=[],waiting=[],pending=[];
 for(const row of rows){const review=reviewEntry(artifact,getCode(row),strategy);
  (review.status==='WAIT'?waiting:review.status==='DATA'?pending:formal).push({row,review});}
 return {formal,waiting,pending};
}
