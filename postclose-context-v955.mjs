// V9.55 research-only contextual observations. The inputs must be completed
// official daily bars; this module cannot admit, rank, score or execute trades.
// Smoothness formula reconstructed from the mathematical definition of
// Adaptive SNR & S/R Pro [W.AIgo] (win1081402, TradingView); independent implementation.
const N=14, hash=/^[a-f0-9]{64}$/, positive=x=>Number.isFinite(x)&&x>0;
const dateOk=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const valid=b=>b&&dateOk(b.date)&&b.completed!==false&&b.isComplete!==false&&!b.suspended&&
 ['open','high','low','close'].every(k=>positive(b[k]))&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);
const result=(state,reason)=>({state,reason,lines:['走勢品質與支撐壓力：'+reason+'，暫不判讀。']});
const price=(x,unit)=>x.toLocaleString('zh-TW',{maximumFractionDigits:2})+' '+unit;

export function verifiedPriceWindow(raw,{index=false}={}){
 const date=raw?.closeDate, cal=raw?.tradingCalendar, basis=raw?.priceAdjustment,
  b=index?raw?.dailySeries:raw?.canonicalBars, daily=raw?.dailySeries;
 if(!dateOk(date)||raw.completed!==true||raw.isComplete===false||raw.suspended||
    raw.dailySeriesMeta?.onlyCompletedBars!==true||raw.dailySeriesMeta.lastDate!==date||
    basis?.verified!==true||raw.corporateActionUnresolved||raw.priceAdjustmentConsistent===false||
    !Array.isArray(b)||!Array.isArray(daily)||!b.length||b.at(-1)?.date!==date||b.at(-1)?.close!==raw.close||
    !cal?.source||cal.verified!==true||!Array.isArray(cal.dates)||
    cal.dates.some((d,i)=>!dateOk(d)||i&&d<=cal.dates[i-1]))return null;
 if(index){
  if(raw.instrumentType!=='TAIEX'||raw.symbol!=='TAIEX'||raw.market!=='TWSE_INDEX'||
     basis.basis!=='OFFICIAL_INDEX_LEVEL'||!hash.test(raw.sourceReceipt?.sha256||'')||
     !/TWSE/i.test(raw.dailySeriesMeta.priceSource||'')||raw.provenance==='ILLUSTRATION'||raw.prediction)return null;
 }else{
  const evidence=raw.officialArchiveEvidence;
  if(!['TWSE','TPEX'].includes(raw.market)||!raw.stock||raw.isComplete!==true||!['COMMON','COMMON_STOCK','ORDINARY'].includes(raw.securityType)||
      raw.tickRuleVerified!==true||basis.basis!=='UNADJUSTED_OFFICIAL_OHLC'||evidence?.schema!=='OFFICIAL_RESEARCH_ARCHIVE_V1'||
      evidence.date!==date||evidence.stock!==raw.stock||evidence.market!==raw.market||!Array.isArray(evidence.sourceDays))return null;
 }
 const end=cal.dates.indexOf(date),length=Math.min(120,b.length),tail=b.slice(-length),also=daily.slice(-length);
 if(end<length-1||also.length!==length||tail.some((row,i)=>!valid(row)||row.date!==cal.dates[end-length+1+i]||
   ['date','open','high','low','close'].some(k=>row[k]!==also[i]?.[k])))return null;
 if(!index){
  const map=new Map();
  for(const d of raw.officialArchiveEvidence.sourceDays){if(map.has(d?.date))map.set(d.date,null);else map.set(d?.date,d);}
  if(tail.some(b=>{const e=map.get(b.date);return !e?.source||!hash.test(e.sourceSha256||'');}))return null;
 }
 // A verified raw-price archive is not the same as verified no corporate actions.
 // Real receipts may eventually provide this stronger evidence.
 const actionsVerified=index||basis.corporateActionsVerified===true;
 if(!index&&raw.corporateActions?.some(e=>!dateOk(e.date)||e.date>=tail[0].date&&e.date<=date))return null;
 return {bars:tail,actionsVerified,date,unit:index?'點':'元'};
}
const ratio=(numerator,denominator)=>denominator>0?Math.min(1,Math.abs(numerator)/denominator):null;
function tnr(b){
 const rows=b.slice(-N-1);
 if(rows.length!==N+1)return null;
 return ratio(rows.at(-1).close-rows[0].close,rows.slice(1).reduce((sum,z,i)=>sum+Math.abs(z.close-rows[i].close),0));
}
export function trendSmoothness(b){
 if(!Array.isArray(b)||b.length<N+1||b.some((z,i)=>!valid(z)||i&&z.date<=b[i-1].date))return null;
 const rows=b.slice(-N),move=rows.at(-1).close-rows[0].open;
 const snr=ratio(move,rows.reduce((sum,z)=>sum+Math.abs(z.close-z.open),0)),t=tnr(b);
 if(snr===null||t===null)return null;
 const previous=[tnr(b.slice(0,-2)),tnr(b.slice(0,-1)),t],acceleration=previous.every(Number.isFinite)?t>previous.reduce((s,v)=>s+v,0)/3:null;
 return {period:N,snr,tnr:t,acceleration,direction:move>0?'UP':move<0?'DOWN':'FLAT',
   quality:snr>=.7?'SMOOTH':snr>=.4?'PROGRESSING':'NOISY'};
}
// A pivot is available only after its complete right-hand confirmation window.
// Equal extremes do not confirm a unique pivot, and dates are preserved.
export function confirmedPivots(b,leftRight=5){
 if(![5,10].includes(leftRight)||!Array.isArray(b)||b.some((z,i)=>!valid(z)||i&&z.date<=b[i-1].date))return [];
 const out=[];
 for(let i=leftRight;i+leftRight<b.length;i++){
  const z=b[i],near=b.slice(i-leftRight,i+leftRight+1).filter((_,j)=>j!==leftRight);
  for(const [kind,key,cmp] of [['HIGH','high',(a,c)=>a>c],['LOW','low',(a,c)=>a<c]]){
   if(near.every(x=>cmp(z[key],x[key])))out.push({kind,price:z[key],pivotDate:z.date,confirmedAt:b[i+leftRight].date,window:leftRight});
  }
 }
 return out;
}
function nearest(b){
 const last=b.at(-1),previous=b.at(-2),p=confirmedPivots(b,5),major=confirmedPivots(b,10);
 const sort=(a,c)=>Math.abs(a.price-last.close)-Math.abs(c.price-last.close)||c.confirmedAt.localeCompare(a.confirmedAt);
 // A level on the other side remains an old high/low, never silently called
 // active support or pressure: show only confirmed appropriate-side pivots.
 return {support:p.filter(x=>x.kind==='LOW'&&x.price<last.close).sort(sort)[0]??null,
  resistance:p.filter(x=>x.kind==='HIGH'&&x.price>last.close).sort(sort)[0]??null,
  touched:p.filter(x=>x.price===last.close).sort(sort)[0]??null,
  majorSupport:major.filter(x=>x.kind==='LOW'&&x.price<last.close).sort(sort)[0]??null,
  majorResistance:major.filter(x=>x.kind==='HIGH'&&x.price>last.close).sort(sort)[0]??null,
  crossedSupport:p.filter(x=>x.kind==='LOW'&&x.confirmedAt<=previous.date&&previous.close>=x.price&&last.close<x.price).sort(sort)[0]??null,
  crossedResistance:p.filter(x=>x.kind==='HIGH'&&x.confirmedAt<=previous.date&&previous.close<=x.price&&last.close>x.price).sort(sort)[0]??null};
}
export function postcloseContext(raw,options={}){
 const x=verifiedPriceWindow(raw,options);
 if(!x)return result('DATA_INSUFFICIENT','同日官方日K、價格口徑或交易日曆待核對');
 const {bars,actionsVerified,unit,date}=x,smooth=trendSmoothness(bars);
 if(!smooth)return result('DATA_INSUFFICIENT','至少需要15根連續完成日K與非零變動');
 const values='SNR '+smooth.snr.toFixed(2)+'／TNR '+smooth.tnr.toFixed(2);
 if(!actionsVerified)return {state:'RAW_REFERENCE_ONLY',date,lines:[values+'（未還原價格試算；歷史除權息待核對，暫不作趨勢品質判斷。）','支撐壓力／箱型：歷史除權息待核對，不列確認價。'],smoothness:{...smooth,quality:null,direction:null,acceleration:null},levels:null};
 const level=nearest(bars),label={UP:'向上',DOWN:'向下',FLAT:'持平'}[smooth.direction],quality={SMOOTH:'走勢較順',PROGRESSING:'正在推進',NOISY:'來回震盪較多'}[smooth.quality];
 const lines=[values+'｜'+label+'、'+quality+'；'+(smooth.acceleration===true?'TNR較近三次均值高。':'')+'不是買進訊號。',...[
  ['支撐參考',level.support],['壓力參考',level.resistance]
 ].map(([name,p])=>name+'：'+(p?price(p.price,unit)+'（'+p.pivotDate+'，'+p.confirmedAt+'確認）':'暫無已核對關卡'))];
 const dated=(p)=>price(p.price,unit)+'（'+p.pivotDate+'，'+p.confirmedAt+'確認）';
 if(level.majorSupport||level.majorResistance)lines.push('主要關卡（轉折前後各10日）：'+[level.majorSupport&&'支撐 '+dated(level.majorSupport),level.majorResistance&&'壓力 '+dated(level.majorResistance)].filter(Boolean).join('；'));
 if(level.touched)lines.push('收盤碰到 '+dated(level.touched)+'，不算越過。');
 if(level.crossedSupport)lines.push('收盤跌破先前已確認的低點 '+dated(level.crossedSupport)+'。');
 if(level.crossedResistance)lines.push('收盤站上先前已確認的高點 '+dated(level.crossedResistance)+'，仍待後續守穩。');
 const range=options.rangeResearch?.state==='RESEARCH_ONLY'&&options.rangeResearch.date===date?options.rangeResearch.range:null;
 const rangeText=range&&range.asOf===date&&positive(range.boxLow)&&positive(range.boxHigh)&&range.boxLow<range.boxHigh&&
  dateOk(range.boxStartDate)&&dateOk(range.boxEndDate)&&range.boxStartDate<=range.boxEndDate&&range.boxEndDate<date&&bars.some(b=>b.date===range.boxStartDate)&&bars.some(b=>b.date===range.boxEndDate)?
  {levelLow:range.boxLow,levelHigh:range.boxHigh,from:range.boxStartDate,through:range.boxEndDate,
   state:bars.at(-1).close>range.boxHigh?'收盤站上箱頂':bars.at(-1).close<range.boxLow?'收盤跌破箱底':
    range.direction==='UP'&&range.failureDate===date?'收盤跌回原箱內，原突破失效':
    range.direction==='DOWN'&&range.failureDate===date?'收盤站回箱內，原跌破失效':'區間內觀察'}:null;
 lines.push(rangeText?'箱型：'+price(rangeText.levelLow,unit)+'～'+price(rangeText.levelHigh,unit)+'（'+rangeText.from+'～'+rangeText.through+'）；'+rangeText.state+'。':'箱型：目前無同日確認區間，不當買進條件。');
 return {state:'RESEARCH_ONLY',date,smoothness:smooth,levels:level,range:rangeText,lines};
}
