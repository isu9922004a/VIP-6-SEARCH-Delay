import LifeCore from '../kline-life-03-core-v1.js';
import LifeVisual from '../life-line-visual-v972.js';
export function stockLifeModel(raw){
 if(raw?.priceAdjustment?.verified!==true||raw?.priceAdjustment?.basis!=='UNADJUSTED_OFFICIAL_OHLC'||raw?.volumeUnit!=='shares')return null;
 // Verify the identical stock/date/OHLCV binding and exchange-source audit used by the website.
 const analysis=LifeCore.withSource({
  code:raw.stock,name:raw.name,date:raw.closeDate,sourceBars:raw.dailySeries,
  completed:raw.completed,isComplete:raw.isComplete,validation:{technicalModelAvailable:true}
 },raw);
 const study=LifeCore.evaluate(analysis);
 if(study.state==='INSUFFICIENT_DATA')return null;
 const model=LifeVisual.model(study,{source:raw});
 return model;
}


const states=Object.freeze({RESISTANCE_WATCH:'尚未收盤突破',BREAKOUT_INITIAL:'已收盤突破，仍待守穩',BREAKOUT_HELD:'突破後仍守住',BREAKOUT_CONFIRMED:'已收盤突破',BREAKOUT_FAILED:'突破後失守',SUPPORT_WATCH:'尚未收盤跌破支撐',SUPPORT_BROKEN:'收盤已跌破支撐',SUPPORT_RECLAIMED:'已站回生命線，尚未確認轉強',RETEST_HELD:'回測後仍守住'});
const money=new Intl.NumberFormat('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});
export function stockLifeText(raw,date){
 const unavailable='🛡️ 生命線：同日資料尚未核驗，暫不列價。';
 try{
  if(raw?.closeDate!==date||raw?.dailySeries?.at(-1)?.date!==date)return unavailable;
  const m=stockLifeModel(raw);
  if(!m)return unavailable;
  const title='🛡️ 生命線｜'+m.trend.label;
  const day=m.event?.k3Date;
  const valid=typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&day<=date&&Number.isFinite(m.line)&&m.line>0;
  if(!valid)return title+'\n尚未形成可確認的生命線。';
  const level=money.format(m.line)+' 元（'+day+' K3）';
  if(m.referenceOnly)return title+'\n歷史生命線：'+level+'，僅供參考。';
  if(!['SUPPORT','RESISTANCE'].includes(m.currentRole)||!Number.isFinite(m.close))return title+'\n尚未形成可確認的生命線。';
  const delta=Math.round(m.close*100)-Math.round(m.line*100);
  return title+'\n'+(states[m.lifecycleState]||'生命線待觀察')+'｜'+level+'\n'+(delta===0?'收盤與生命線顯示價位相同':'收盤比生命線'+(delta>0?'高 ':'低 ')+money.format(Math.abs(delta)/100)+' 元');
 }catch{return unavailable;}
}
