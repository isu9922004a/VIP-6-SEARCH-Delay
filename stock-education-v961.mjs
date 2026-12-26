// V9.61. Read-only explanations, not a selector, score, rank, entry or exit signal.
const dateOk=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const hash=/^[a-f0-9]{64}$/;
const positive=x=>Number.isFinite(x)&&x>0;
const money=x=>x.toLocaleString('zh-TW',{maximumFractionDigits:2})+' 元';
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const fields=['date','open','high','low','close','volume'];
const safe=b=>b&&dateOk(b.date)&&b.completed!==false&&b.isComplete!==false&&!b.suspended&&!b.noTrades&&
 fields.slice(1).every(k=>positive(b[k]))&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close);
const base=[
 '支撐區防守進度（多）：跌破支撐又拉回，不等於已經守穩。要再回到原支撐區測試並站穩，才算多一項觀察證據。',
 '跳空缺口回補警戒：假設昨天最高50元、今天最低52元，50～52元就是向上缺口。跌進缺口是開始回補，跌到50元是完全回補；收盤低於50元，原支撐觀察失效。',
 '高開回吐警示：開盤很強，收盤卻把漲幅吐回，並不算強勢確認。'
];
function pending(reason,date=null) {
 return {state:'DATA_INSUFFICIENT',date,lines:[reason+'，暫不判定個股的支撐、缺口及高開回吐狀態，不列確認價。',...base]};
}
export function verifiedEducationBars(raw) {
 const date=raw?.closeDate,cal=raw?.tradingCalendar,e=raw?.officialArchiveEvidence,b=raw?.canonicalBars,daily=raw?.dailySeries;
 if(!dateOk(date)||!['TWSE','TPEX'].includes(raw.market)||!['COMMON','COMMON_STOCK','ORDINARY'].includes(raw.securityType)||
    !raw.stock||raw.tickRuleVerified!==true||raw.completed!==true||raw.isComplete!==true||raw.suspended||raw.volumeUnit!=='shares'||
    raw.dailySeriesMeta?.onlyCompletedBars!==true||raw.dailySeriesMeta.lastDate!==date||
    raw.priceAdjustment?.verified!==true||raw.priceAdjustment.basis!=='UNADJUSTED_OFFICIAL_OHLC'||raw.corporateActionUnresolved||raw.priceAdjustmentConsistent===false||
    e?.schema!=='OFFICIAL_RESEARCH_ARCHIVE_V1'||e.stock!==raw.stock||e.market!==raw.market||e.date!==date||
    cal?.verified!==true||!cal.source||!Array.isArray(cal.dates)||cal.dates.some((d,i)=>!dateOk(d)||i&&d<=cal.dates[i-1])||
    !Array.isArray(b)||!Array.isArray(daily)||!Array.isArray(e.sourceDays)||b.at(-1)?.date!==date||b.at(-1)?.close!==raw.close)return null;
 const tail=b.slice(-26),also=daily.slice(-tail.length),end=cal.dates.indexOf(date);
 if(tail.length<26||end<tail.length-1||also.length!==tail.length||tail.some((z,i)=>!safe(z)||z.date!==cal.dates[end-tail.length+1+i]||fields.some(k=>z[k]!==also[i]?.[k])))return null;
 const days=new Map();
 for(const row of e.sourceDays){if(days.has(row?.date))days.set(row.date,null);else days.set(row?.date,row);}
 if(tail.some(z=>{const day=days.get(z.date);return !day?.source||!hash.test(day.sourceSha256||'');}))return null;
 return tail;
}
const liquid=(b,i)=>i>=5&&b[i].volume>=1e6&&mean(b.slice(i-5,i).map(z=>z.volume))>=1e6&&b[i].close>=5;

export function supportDefense(b) {
 for(let i=b.length-1;i>=Math.max(20,b.length-6);i--){
  const z=b[i],prior=b.slice(i-20,i),s=Math.min(...prior.map(x=>x.low)),upper=s*1.015,range=z.high-z.low;
  const touches=prior.map((x,j)=>x.low>=s&&x.low<=upper&&x.close>=s?j:-1).filter(j=>j>=0);
  if(touches.length<2||touches.at(-1)-touches[0]<3||range<=0||!liquid(b,i)||
     !(z.low<s*.995&&z.close>=upper&&(Math.min(z.open,z.close)-z.low)/range>=.4&&(z.close-z.low)/range>=.6))continue;
  const following=b.slice(i+1),next=following[0],failed=following.find(x=>x.low<s||x.close<s);
  const state=failed?'INVALIDATED':!next?'WAIT_RETEST':
    next.low>=s&&next.low<=upper&&next.close>=upper&&next.close>next.open&&next.close>z.close&&liquid(b,i+1)?'RETEST_HELD':'NOT_CONFIRMED';
  return {state,date:z.date,zoneLow:s,zoneHigh:upper,retestDate:next?.date??null,invalidatedDate:failed?.date??null};
 }
 return {state:'NO_PATTERN'};
}
export function trueGap(b) {
 for(let i=b.length-1;i>=Math.max(1,b.length-10);i--){
  const z=b[i],p=b[i-1],direction=z.low>p.high?'UP':z.high<p.low?'DOWN':null;
  if(!direction)continue;
  const up=direction==='UP',zoneLow=up?p.high:z.high,zoneHigh=up?z.low:p.low;
  let contactDate=null,partialDate=null,filledDate=null,invalidatedDate=null;
  for(const row of b.slice(i+1)){
   const edge=up?row.low:row.high;
   if(up?edge<=zoneHigh:edge>=zoneLow)contactDate??=row.date;
   if(up?edge<zoneHigh&&edge>zoneLow:edge>zoneLow&&edge<zoneHigh)partialDate??=row.date;
   if(up?edge<=zoneLow:edge>=zoneHigh)filledDate??=row.date;
   if(up?row.close<zoneLow:row.close>zoneHigh)invalidatedDate??=row.date;
  }
  return {state:invalidatedDate?'INVALIDATED':filledDate?'FULL_FILL':partialDate?'PARTIAL_FILL':contactDate?'TOUCH':'OPEN',
   date:z.date,direction,zoneLow,zoneHigh,contactDate,partialDate,filledDate,invalidatedDate};
 }
 return {state:'NO_PATTERN'};
}
export function highOpenFade(b) {
 const p=b.at(-2),z=b.at(-1),ma20=mean(b.slice(-21,-1).map(x=>x.close));
 if(p.close>p.open&&p.close>=1.08*ma20&&z.open>=p.close*1.03&&z.open>z.close&&z.close<=p.close)
  return {state:'HIGH_OPEN_FADE',date:z.date,open:z.open,close:z.close,previousClose:p.close};
 return {state:'NO_PATTERN'};
}
export function buildBeginnerRiskHints(raw) {
 const bars=verifiedEducationBars(raw);
 if(!bars)return pending('同日官方日線、交易日或價格資料待核對',raw?.closeDate);
 if(raw.priceAdjustment.corporateActionsVerified!==true||
    (Array.isArray(raw.corporateActions)&&raw.corporateActions.some(x=>!dateOk(x?.date)||x.date>=bars[0].date&&x.date<=raw.closeDate)))
  return pending('歷史除權息／分割等價格調整尚未完整核對',raw.closeDate);
 const scoped=bars.slice(-11).map(z=>raw.officialArchiveEvidence.sourceDays.find(x=>x.date===z.date));
 const scope=scoped[0]?.volumeScope;
 const volumeReady=['TWSE_REGULAR_ODD_AFTER_HOURS_WITH_BLOCK','TWSE_REGULAR_ODD_AFTER_HOURS_WITHOUT_BLOCK'].includes(scope)&&scoped.every(x=>x?.volumeScopeVerified===true&&x.volumeScope===scope);
 const support=volumeReady?supportDefense(bars):{state:'DATA_INSUFFICIENT'},gap=trueGap(bars),fade=highOpenFade(bars);
 const supportText=support.state==='DATA_INSUFFICIENT'?'近11交易日成交量統計口徑待核對，暫不確認支撐或列價。':support.state==='NO_PATTERN'?'最近沒有符合本項研究條件的支撐收回；不代表沒有其他支撐。':
  support.date+' 跌破後收回 '+money(support.zoneLow)+'～'+money(support.zoneHigh)+'；'+({
   WAIT_RETEST:'還沒確認守穩，先等下一個交易日收盤。',
   RETEST_HELD:'隔日回到原支撐區並收回，暫時守住；不代表可以買進。',
   NOT_CONFIRMED:'隔日沒有符合重新站穩的條件，不算確認。',
   INVALIDATED:'後來再次跌破原支撐，這次觀察計畫失效。'
  })[support.state];
 const gapText=gap.state==='NO_PATTERN'?'最近10個完成交易日沒有全區間跳空缺口；開盤高於昨收不一定是缺口。':
  gap.date+' '+(gap.direction==='UP'?'向上':'向下')+'缺口 '+money(gap.zoneLow)+'～'+money(gap.zoneHigh)+'；'+({
   OPEN:'目前還沒有碰到缺口。',
   TOUCH:'碰到缺口邊緣，還沒有進入。',
   PARTIAL_FILL:'已進入缺口，但尚未到另一端。',
   FULL_FILL:'已到缺口另一端（完全回補），不代表守穩或反轉。',
   INVALIDATED:'收盤曾越過缺口另一端，原'+(gap.direction==='UP'?'支撐':'壓力')+'觀察失效。'
  })[gap.state];
 const fadeText=fade.state==='HIGH_OPEN_FADE'?'今天開盤 '+money(fade.open)+'，收盤 '+money(fade.close)+'，已回到昨收 '+money(fade.previousClose)+' 或以下；短線過熱後高開回吐，避免把它當成追價理由。':'本日沒有符合這項高開回吐條件；不代表沒有其他追高風險。';
 return {state:'RESEARCH_ONLY',date:raw.closeDate,support,gap,fade,lines:[
  '支撐區防守進度（多）：'+supportText,
  '跳空缺口回補警戒：'+gapText+' 這是相鄰兩根日K的缺口，與三根K棒的FVG不同。',
  '高開回吐警示：'+fadeText,
  '以上僅為盤後風險觀察，未證明高勝率，不影響正式策略評分或排名。'
 ]};
}
