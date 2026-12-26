// Pure display and sizing helpers. Price comparability belongs to PRICE_WINDOW_V1;
// these functions do not certify raw bars, score stocks or change entry signals.
const positive=n=>Number.isFinite(n)&&n>0;
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function validBars(bars){
 for(let i=0;i<bars.length;i++){
  const b=bars[i];
  if(!b||!validDate(b.date)||(i&&b.date<=bars[i-1].date)||
     ![b.open,b.high,b.low,b.close].every(positive)||
     b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close))return false;
 }
 return true;
}

// A break starts a fresh segment at i. Its first close can be used on i+1,
// but the change from the previous segment cannot contribute to the seed.
export function computeAtrSeries(bars,period=14,continuity){
 if(!Array.isArray(bars))return [];
 const values=Array(bars.length).fill(null);
 if(period&&typeof period==='object'){continuity=period;period=period.period??14;}
 const contiguous=typeof continuity==='function'?continuity:continuity?.isContiguous;
 if(!Number.isSafeInteger(period)||period<=0||bars.length<=period||!validBars(bars)||
    (contiguous!=null&&typeof contiguous!=='function'))return values;
 let count=0,sum=0,atr=null;
 for(let i=1;i<bars.length;i++){
  if(contiguous&&!contiguous(bars,i)){
   count=0;sum=0;atr=null;continue;
  }
  const {high,low}=bars[i],prior=bars[i-1].close;
  const tr=Math.max(high-low,Math.abs(high-prior),Math.abs(low-prior));
  if(count<period){
   sum+=tr;
   if(++count<period)continue;
   atr=sum/period;
  }else atr=(atr*(period-1)+tr)/period;
  values[i]=Number.isFinite(atr)?atr:null;
 }
 return values;
}

export function atrFromValue(close,atr14){
 if(!positive(close)||!Number.isFinite(atr14)||atr14<0)return null;
 const atrPct=atr14/close*100;
 if(!Number.isFinite(atrPct))return null;
 const [tier,label]=atrPct<1.8?['low','平穩']:atrPct<3.5?['medium','適中']:['high','波動較大'];
 const stop=n=>close-n*atr14>0?close-n*atr14:null;
 return {atr14,atrPct,tier,label,stop2x:stop(2),stop3x:stop(3)};
}
export function atrSummary(bars,period=14,continuity){
 const value=computeAtrSeries(bars,period,continuity).at(-1);
 return value==null?null:atrFromValue(bars.at(-1).close,value);
}

// Call after checking the release's date, hash, ex-rights receipts and stock
// identity. A pre-ATR publication is valid, but has no verified ATR to show.
export function verifiedWindowAtr(bars,record){
 if(record?.state!=='ALIGNED'||!Array.isArray(bars)||bars.length!==26)return null;
 const stored=record.atr14??record.entryGuard?.atr14;
 if(!positive(stored))return null;
 const summary=atrSummary(bars);
 if(!summary||Math.round(summary.atr14*1e4)/1e4!==stored)return null;
 if(record.entryGuard?.atr14!=null&&record.entryGuard.atr14!==stored)return null;
 return summary;
}

export function computeTrailingStopSeries(bars,{period=14,multiplier=3,isContiguous}={}){
 const values=computeAtrSeries(bars,period,isContiguous);
 let previous=null;
 return values.map((atr,i)=>{
  // Warm-up values are null again after every break in the supplied calendar.
  if(atr===null||!positive(multiplier)){previous=null;return null;}
  const candidate=bars[i].high-multiplier*atr;
  previous=previous===null?candidate:Math.max(previous,candidate);
  return positive(previous)?{stop:previous,broken:bars[i].close<previous}:null;
 });
}

// Use the decimal inputs' common scale for BOTH floors. For example, JS
// subtraction makes 100 - 99.8 slightly larger than 0.20, losing one share.
function moneyUnits(values){
 const parts=values.map(n=>{
  const [mantissa,exp='0']=String(n).split('e');
  const [whole,fraction='']=mantissa.split('.');
  return {digits:BigInt(whole+fraction),scale:fraction.length-Number(exp)};
 });
 const scale=Math.max(0,...parts.map(p=>p.scale));
 const units=parts.map(p=>p.digits*10n**BigInt(scale-p.scale));
 return {units,asNumber:n=>Number(String(n)+'e-'+scale)};
}

export function positionSize(input={}){
 const {entry,stop,riskBudget,capital,atr14}=input??{};
 const error=message=>({ok:false,error:message});
 if(!positive(entry)||!positive(stop)||entry<=stop)return error('進場價與停損價須大於 0，且停損價須低於進場價。');
 if(!positive(riskBudget))return error('請輸入大於 0 的單筆風險金額。');
 if(capital!=null&&!positive(capital))return error('投入本金須大於 0，或留空。');
 const {units:[buy,sell,budget,cash],asNumber}=moneyUnits([entry,stop,riskBudget,capital??0]);
 const loss=buy-sell;
 const riskPerShare=asNumber(loss),riskPctOfEntry=riskPerShare/entry*100;
 const riskShares=Number(budget/loss);
 const affordableShares=capital==null?null:Number(cash/buy);
 const cappedByCapital=affordableShares!==null&&riskShares>affordableShares;
 const maxShares=cappedByCapital?affordableShares:riskShares;
 if(!Number.isSafeInteger(riskShares)||affordableShares!==null&&!Number.isSafeInteger(affordableShares))
  return error('金額或股數超出可精確試算的範圍。');
 const estimatedCost=asNumber(buy*BigInt(maxShares)),estimatedMaxLoss=asNumber(loss*BigInt(maxShares));
 if(!Number.isFinite(estimatedCost))return error('預估投入金額過大。');
 const stopInAtr=positive(atr14)&&Number.isFinite(riskPerShare/atr14)?riskPerShare/atr14:null;
 let atrHint=null;
 if(stopInAtr!==null){
  const multiple=stopInAtr.toFixed(1)+'×ATR';
  atrHint=stopInAtr<1?'停損距離小於 1 日正常波幅（約 '+multiple+'），盤中容易被正常震盪洗出場':
   stopInAtr>3?'停損空間超過 3×ATR（約 '+multiple+'），空間偏寬，建議縮減部位':
   '停損距離約 '+multiple+'，落在常見波動容忍區間';
 }
 return {ok:true,riskPerShare,riskPctOfEntry,riskShares,affordableShares,maxShares,cappedByCapital,
  lots:Math.floor(maxShares/1000),oddShares:maxShares%1000,estimatedCost,estimatedMaxLoss,stopInAtr,atrHint};
}
