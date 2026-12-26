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
   const flow=institutionalTenDay(s.s,stocks.dates,date);
   if(flow)out.push(flow.summary,flow.change,'每日法人合計（張）｜'+flow.tape);
  }
 }
 return out;
}

// Only call after the dated, signed official chips release has been validated.
// The last ten rows must cover ten distinct consecutive supplied sessions.
export function institutionalTenDay(rows,dates,date){
 if(!Array.isArray(rows)||!Array.isArray(dates)||rows.length!==20||dates.length!==20||
    dates.at(-1)!==date||dates.some((d,i)=>!/^\d{4}-\d{2}-\d{2}$/.test(d)||(i&&d<=dates[i-1]))||
    rows.some((r,i)=>!Array.isArray(r)||r[0]!==dates[i]||r.length<5||
      !r.slice(1,5).every(Number.isFinite)||Math.abs(r[1]+r[2]+r[3]-r[4])>0.00001))return null;
 const t=rows.slice(-10),sum=a=>a.reduce((n,r)=>n+r[4],0);
 const before=sum(t.slice(0,5)),recent=sum(t.slice(5));
 const buys=t.filter(r=>r[4]>0).length,sells=t.filter(r=>r[4]<0).length;
 const direction=before>0&&recent<0?'前5日買超、最近5日轉賣超，留意籌碼轉弱':before<0&&recent>0?'前5日賣超、最近5日轉買超':recent<0?'最近5日合計賣超':recent>0?'最近5日合計買超':'最近5日買賣超相抵';
 return {summary:'近10日法人合計 '+fmt.format(before+recent)+' 張｜買超 '+buys+' 日、賣超 '+sells+' 日',
   change:'前5日 '+fmt.format(before)+' 張 → 最近5日 '+fmt.format(recent)+' 張｜'+direction,
   tape:t.map(r=>r[0].slice(5).replace('-','/')+' '+fmt.format(r[4])).join('｜')};
}
