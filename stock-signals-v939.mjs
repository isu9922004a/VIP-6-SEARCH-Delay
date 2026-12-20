const strategyLabels={1:'主升段',2:'隔日當沖',3:'強勢飆股',4:'主力生命線',5:'帶量突破20日均線',6:'MACD+'};
const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:3,signDisplay:'exceptZero'});
export function stockSignalLabels({code,date,ranks=[],stocks}){
 if(!/^\d{4,6}$/.test(code||'')||!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return [];
 const out=[];
 for(const strategy of [1,2,3,4,5,6]){
  if(ranks.some(r=>r?.strategy===strategy&&r.date===date&&Array.isArray(r.codes)&&r.codes.includes(code)))out.push(strategyLabels[strategy]);
 }
 // Already verified and loaded by the published chips card; never initiate a read here.
 if(stocks?.schema==='V930_CHIPS_STOCKS_V1'&&stocks.productionReady===true&&stocks.stale===false&&stocks.tradeDate===date){
  const s=stocks.stocks?.[code], streak=s?.st?.[3], net=s?.tot5;
  if(s&&Number.isInteger(streak)&&Math.abs(streak)<=20&&Number.isFinite(net)){
   const direction=streak>0?'連買 '+streak+' 日':streak<0?'連賣 '+Math.abs(streak)+' 日':'';
   const row=s.s?.at(-1), one=row?.[0]===date&&Number.isFinite(row[4])?row[4]:null;
   out.push('三大法人｜'+(one===null?'當日待核對':'當日 '+fmt.format(one)+' 張')+
    '｜近 5 日 '+fmt.format(net)+' 張'+(direction?'｜'+direction:''));
   out.push('這是近期買賣差額，不代表持股已增加。');
  }
 }
 return out;
}
