// Display only. Inputs are same-date verified facts selected by the caller;
// this module does not evaluate either strategy or change any candidate list.
const positive = value => Number.isFinite(value) && value > 0;
const whole = new Intl.NumberFormat('zh-TW', {maximumFractionDigits:0});
const fractional = new Intl.NumberFormat('zh-TW', {minimumFractionDigits:2,maximumFractionDigits:4});
const money = value => (Number.isInteger(value) ? whole : fractional).format(value) + ' 元';
const validDate = value => {
 if(typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const day = new Date(value + 'T00:00:00Z');
 return Number.isFinite(+day) && day.toISOString().slice(0,10) === value;
};
const level = (id, label, price, date, latest) => ({
 id,label,price,...(validDate(date) && date <= latest ? {date} : {})
});

// Exact published statistical scopes only. Unknown or absent evidence cannot establish comparability.
const comparableScopes = new Set([
 'TWSE_REGULAR_ODD_AFTER_HOURS_WITH_BLOCK',
 'TWSE_REGULAR_ODD_AFTER_HOURS_WITHOUT_BLOCK'
]);
export function sameVerifiedVolumeScope(scopes, count) {
 return Array.isArray(scopes) && Number.isInteger(count) && count > 1 &&
  scopes.length === count && comparableScopes.has(scopes[0]) &&
  Array.from(scopes).every(scope => scope === scopes[0]);
}

function byVolume(dayVolume, prior, scopes) {
 if(!sameVerifiedVolumeScope(scopes, 6))return '量能：成交量統計口徑待核對。';
 const five = Array.isArray(prior) && prior.length === 5 ? Array.from(prior) : [];
 if(five.length !== 5 || !five.every(v => Number.isFinite(v) && v >= 0) ||
    !Number.isFinite(dayVolume) || dayVolume < 0)return '量能：前 5 個交易日與當日成交量待核對。';
 const mean = five.reduce((sum,v) => sum + v,0) / 5, ratio = dayVolume/mean;
 if(!positive(mean) || !Number.isFinite(ratio))return '量能：前 5 個交易日均量待核對。';
 const direction = dayVolume > five[4] ? '比前一個交易日多' : dayVolume < five[4] ? '比前一個交易日少' : '與前一個交易日相同';
 return '量能：'+direction+'，是前 5 個交易日均量的 '+ratio.toFixed(2)+' 倍。';
}

function hookProgress(close, hook, date) {
 if(!hook || typeof hook !== 'object')return null;
 const {priorLow,priorMa10,priorHigh,peakHigh,period,priorDate,peakDate} = hook;
 if(![priorLow,priorMa10,priorHigh,peakHigh].every(positive) || priorLow > priorHigh ||
    priorHigh > peakHigh || !Number.isSafeInteger(period) || period < 1)return null;
 const lines = [];
 let status;
 if(close > peakHigh){
  status = 'hook-above-peak';
  lines.push('型態：收 '+money(close)+'，已站上前一個交易日高點 '+money(priorHigh)+' 和這一波前高 '+money(peakHigh)+'。');
 }else if(close === peakHigh){
  status = 'hook-touch-peak';
  lines.push('型態：收 '+money(close)+'，碰到這一波前高 '+money(peakHigh)+'，還不算站上。');
 }else if(close > priorHigh){
  status = 'hook-above-prior-high';
  lines.push('型態：收 '+money(close)+'，已越過前一個交易日高點 '+money(priorHigh)+'，但還沒站上這一波前高 '+money(peakHigh)+'。');
 }else if(close === priorHigh){
  status = 'hook-touch-prior-high';
  lines.push('型態：收 '+money(close)+'，碰到前一個交易日高點 '+money(priorHigh)+'，還不算站上。');
 }else{
  status = 'hook-below-prior-high';
  lines.push('型態：收 '+money(close)+'，還沒站上前一個交易日高點 '+money(priorHigh)+'。');
 }
 return {status,lines,levels:[
  level('prior-low','回踩觀察',priorLow,priorDate,date),
  level('prior-ma','前一交易日 '+period+' 天均價',priorMa10,priorDate,date),
  level('prior-high','前一交易日高點',priorHigh,priorDate,date),
  level('swing-high','這一波前高',peakHigh,peakDate,date)
 ]};
}

function breakoutProgress(close, breakout, date, retestVolumeScopes) {
 if(!positive(breakout?.level))return null;
 const point = breakout.level, at = money(point);
 let wording;
 switch(breakout.status){
  case 'below-prior-high':
   if(close >= point)return null;
   wording = '收盤還沒站上前 5 個交易日高點 '+at+'，目前沒有突破需要追蹤。';
   break;
  case 'intraday-touch':
   if(close > point)return null;
   wording = '盤中碰到 '+at+'，但沒有越過前高，也還沒收盤站上。';
   break;
  case 'first-close':
   if(close <= point)return null;
   wording = '這次首次收盤站上 '+at+'，還要看之後能不能守住。';
   break;
  case 'confirmed-held':
   if(close <= point)return null;
   wording = '已連續至少兩個交易日收在 '+at+' 上方。';
   break;
  case 'retest-held':
   if(close <= point)return null;
   wording = '突破後拉回到 '+at+' 附近，'+(sameVerifiedVolumeScope(retestVolumeScopes,2)?'量比突破日少，':'')+'收盤仍站在關卡上方。';
   break;
  case 'held':
   if(close < point)return null;
   wording = close === point?'收盤碰到 '+at+'，還不算站上。':'收盤已站上核驗關卡 '+at+'。';
   break;
  case 'intraday-rejected':
   if(close > point)return null;
   wording = '盤中越過 '+at+'，但收盤沒站上這道關卡。';
   break;
  case 'lost':
   wording = close > point?'前次突破失守，目前收盤已站回 '+at+'；原計畫取消，重新核對新突破。':
    close === point?'前次突破失守，目前收盤碰到 '+at+'，還沒站回。':'收盤已跌破原突破關卡 '+at+'；原計畫取消。';
   break;
  case 'waiting':
   wording = close === point?'收盤碰到 '+at+'，還不算站上。':'關卡 '+at+'，突破狀態待核對。';
   break;
  default:return null;
 }
 return {status:breakout.status,lines:['型態：'+wording],levels:[level('breakout','突破關卡',point,breakout.date,date)]};
}

export function buildPatternConfirmationProgress({date,close,previousClose,dayVolume,previousFiveVolumes,volumeScopes,retestVolumeScopes,hook,breakout,dataVerified} = {}) {
 const progress = (status, lines, levels=[]) => ({status,lines,levels});
 if(dataVerified !== true || !validDate(date) || !positive(close))
  return progress('unverified',['型態：盤後資料待核對。']);
 const pattern = hookProgress(close,hook,date) || breakoutProgress(close,breakout,date,retestVolumeScopes) ||
  progress('waiting',['型態：暫無核驗關卡，待核對。']);
 const volume = byVolume(dayVolume,previousFiveVolumes,volumeScopes);
 const comparison = positive(previousClose) && close !== previousClose ?
  '收盤比前一個交易日'+(close > previousClose?'高':'低')+'。' : '';
 pattern.lines.push(volume + comparison);
 if(pattern.levels[0]?.id === 'prior-low'){
  const relation = close > hook.priorMa10?'高於':close < hook.priorMa10?'低於':'等於';
  pattern.lines.push((close < hook.priorLow?'收盤低於 ':'回踩觀察：')+money(hook.priorLow)+
   (close < hook.priorLow?'（前一交易日低點，僅供觀察）；':'（前一交易日低點）；')+
   '收盤'+relation+'前一交易日 '+hook.period+' 天均價 '+money(hook.priorMa10)+'。');
 }
 return pattern;
}

// Display-only mapping. Never feed these labels into ranks or trade plan gates.
export function breakoutEvidence(watch, {date, high, close, priorHigh} = {}) {
 if(!validDate(date) || ![high,close,priorHigh].every(positive) || high < close)return null;
 if(watch===null){
  if(close>priorHigh)return null;
  const status=high>priorHigh?'intraday-rejected':high===priorHigh?'intraday-touch':'below-prior-high';
  return {level:priorHigh,date,status};
 }
 if(!watch || !positive(watch.line) || !validDate(watch.date) || watch.date>date)return null;
 const level=watch.line;
 const status=watch.rejected===true?'intraday-rejected':validDate(watch.failed)&&watch.failed>watch.date&&watch.failed<=date?'lost':
  watch.age===0 && watch.date===date && close>level?'first-close':
  watch.date<date && Number.isInteger(watch.age) && watch.age>=1 && watch.age<=3 && close>level && watch.retest===true?'retest-held':
  watch.date<date && Number.isInteger(watch.age) && watch.age>=1 && watch.age<=3 && close>level && Number.isInteger(watch.streak) && watch.streak>=2 && watch.streak<=watch.age+1?'confirmed-held':'waiting';
 return {date:watch.date,level,status};
}
