import {stockCards,researchNotice} from './stock-postclose.mjs';
import {dailyVolume,volumeFromHistory} from '../daily-volume-v949.mjs';
import {pattern} from '../scripts/pattern-v948.mjs';
import {describe} from '../pattern-guide-v948.mjs';
import {stockLifeModel} from './stock-lifeline-v934.mjs';

const positive=n=>Number.isFinite(n)&&n>0;
const fmt=n=>n.toLocaleString('zh-TW',{maximumFractionDigits:2});
const price=n=>fmt(n)+' 元';
const exact=n=>n.toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2})+' 元';
const day=date=>date.slice(5).replace('-','/');
const riskNames={high:'高風險',medium:'中風險',low:'低風險',none:'暫不評級',pending:'待核驗'};


function explanation(p){
 if(p.newHigh)return '收盤衝過 '+price(p.high20)+'（前 20 天最高價）。這次突破品質 '+p.parts[6]+'/15 分，目標價目前仍難估算。';
 if(p.failed)return '盤中碰到前五天高點 '+price(p.high)+'，收盤卻掉回來。買盤還沒守住這個價位。';
 if(p.through)return '收盤站上前五天高點 '+price(p.high)+'。'+(p.expands?'原本靠攏的均線開始往上分開。':'接下來要看能不能守住。');
 if(p.heldBreak)return '回到先前突破的價位附近，收盤仍在上方。先看這一帶能不能繼續撐住。';
 if(p.retest)return '回到 5 天平均價附近，收盤又站回上方。';
 if(p.expands)return '原本靠攏的均線開始往上分開，但收盤還沒超過前五天高點 '+price(p.high)+'。';
 if(p.tight)return '收盤還沒超過前五天高點 '+price(p.high)+'，前一天的三條均線靠得很近。';
 return '近 10 天有 '+p.held+' 天收在 5 天平均價或以上。前五天高點是 '+price(p.high)+'。';
}
const force=['下跌力道減弱，剛轉強','上漲力道比昨天強','上漲力道沒有繼續變強','下跌力道連兩天減弱','下跌力道比昨天弱','下跌力道還沒減弱'];
function verifiedPattern(raw,date){
 try{
  if(raw?.closeDate!==date||raw?.completed!==true||raw?.isComplete!==true||
    raw?.dailySeriesMeta?.onlyCompletedBars!==true||raw?.officialArchiveEvidence?.date!==date||
    raw.officialArchiveEvidence.stock!==raw.stock||raw.volumeUnit!=='shares'||raw.priceAdjustment?.verified!==true||raw.priceAdjustment?.basis!=='UNADJUSTED_OFFICIAL_OHLC')return null;
  const p=pattern(raw.canonicalBars,date);
  if(!p||p.close!==raw.close)return null;
  return p;
 }catch{return null;}
}

// A K3 life line and a breakout high have independent dates and meanings.
const states={
 RESISTANCE_WATCH:'尚未收盤突破',BREAKOUT_INITIAL:'已收盤突破，仍待確認站穩',
 BREAKOUT_HELD:'突破後仍守住',BREAKOUT_CONFIRMED:'已收盤突破',BREAKOUT_FAILED:'突破後失守',
 SUPPORT_WATCH:'收盤仍守住支撐',SUPPORT_BROKEN:'收盤已跌破支撐',
 SUPPORT_RECLAIMED:'已站回生命線，還要確認能否轉強',RETEST_HELD:'拉回後仍守住'
};
function lifeInfo(raw,date){
 const pending={trend:'待核驗',missing:'生命線資料尚未核驗'};
 try{
  if(raw.closeDate!==date||raw.dailySeries?.at(-1)?.date!==date)return pending;
  const m=stockLifeModel(raw);
  if(!m)return pending;
  const k3=m.event?.k3Date,trend=m.trend.label;
  if(!positive(m.line)||!/^\d{4}-\d{2}-\d{2}$/.test(k3)||k3>date)
   return {trend,missing:'尚未形成可確認的生命線'};
  if(m.referenceOnly)return {trend,line:m.line,k3,historical:true};
  if(!['SUPPORT','RESISTANCE'].includes(m.currentRole)||m.close!==raw.close)return pending;
  return {trend,line:m.line,k3,state:states[m.lifecycleState]||'仍待觀察'};
 }catch{return pending;}
}

// Sort raw prices, never display strings. Insert the close first for stable ties.
export function keyLevels(close,{pressure,support,preparatory}={},life={},w=null){
 const items=[];
 function add(label,value,note){
  if(positive(value))items.push({value,text:'▸ '+label+'：'+exact(value)+'（'+note+'）'});
 }
 const active=positive(life.line)&&!life.historical;
 const delta=active?Math.round(close*100)-Math.round(life.line*100):null;
 add('📍 最新收盤價',close,!active?'當日收盤':delta===0?'與生命線同價':
  '比生命線'+(delta>0?'高 ':'低 ')+exact(Math.abs(delta)/100));
 add('🔱 三叉戟壓力線',pressure,'往上靠近較容易遇到賣壓');
 add('🔱 三叉戟支撐線',support,'往下回檔的第一道支撐');
 add('🔱 三叉戟預備防線',preparatory,'支撐失守時的預備防線');
 const combined=active&&w&&!w.rejected&&!w.failed&&w.line===life.line;
 const high=w?'前 '+w.period+' 天高點':'';
 if(life.historical)add('歷史生命線',life.line,life.k3+' K3，僅供參考');
 else if(active)add(combined?'🛡️ 生命線／防守價':'🛡️ 生命線',life.line,
  (life.k3?life.k3+' K3；':'')+(combined?high+'，':'')+(life.state||'仍待觀察'));
 if(w&&!combined){
  const label=w.rejected?'未站穩的前高':w.failed?'原突破防守價':'突破防守價';
  const meaning=w.rejected?'盤中越過，收盤沒守住':w.failed?'曾跌破，這次突破失敗':
   w.streak>=2?'已連續兩天以上收在上方':'仍待確認站穩';
  add(label,w.line,day(w.date)+' 的'+high+'，'+meaning);
 }
 return items.sort((a,b)=>b.value-a.value).map(row=>row.text).join('\n');
}

function watchText(p,watch){
 const w=p.watch;
 if(['none','pending'].includes(watch.level))return watch.detail;
 if(w.rejected)return watch.detail.replace(/^高風險。/,'');
 const held=w.streak>=2,line=price(w.line);
 const start=w.age?day(w.date)+' 突破前 '+w.period+' 天高點，防守價 '+line+'。':'';
 const status=held?'已連續兩天以上收在 '+line+'上方':'還沒連續兩天收在 '+line+'上方';
 const retest=w.retest===null?(held?'還沒':'也還沒')+'拉回到防守價（'+line+'）附近測試':
  w.retest?'拉回測試時成交量縮小':'拉回測試時成交量沒有縮小';
 const caution=(p.wick?'，放量後從高點回落':'')+(p.hot?'，短線偏熱':p.weakening?'，力道減弱':'');
 const progress='突破後觀察進度 '+w.age+'/3 天'+caution+'。';
 const volume=w.volume?'突破有成交量':'突破時成交量不足';
 if(w.failed)return watch.detail.replace(/^高風險。/,'')+volume+'。跌破前，'+status+'，'+retest+'；'+progress;
 return start+volume+(w.volume===held?'，':'，但')+status+'，'+retest+'；'+progress;
}

// Use the unrounded mean for direction. Only format the distance for display.
export function averageRisk(p,g,ma20){
 const delta=p.close-ma20;
 const strength=p.weakening?'力道比昨天弱':force[p.momentum];
 if(Math.abs(delta)<=Number.EPSILON*Math.max(p.close,ma20)*32)
  return '▸ 均價位置提醒：\n  收盤與 20 天平均價相同（乖離 0%），'+strength+'，留意後續收盤位置。';
 const distance=Math.abs(p.gap)||'不到 0.01';
 if(delta<0){
  const warning=p.failed||p.wick||g.risk.startsWith('距上方')||g.risk.startsWith('未列 S 級')?g.risk+'，':'';
  return '▸ 要小心續弱：\n  收盤比 20 天平均價低了 '+distance+'%，'+warning+strength+'，留意續跌與回測風險。';
 }
 const reason=g.risk.replace(/，留意回落$/,'');
 const warning=reason.includes('追高')?reason:reason+'，追高要留意回落';
 return '▸ 要小心追高：\n  收盤比 20 天平均價高出 '+distance+'%，'+warning+'。';
}

function dayNotes(p,g,raw,date,ma20){
 const shares=volumeFromHistory(raw,date);
 const rising=p.close>raw.canonicalBars.at(-2).close;
 const demand=p.ratio>=1.25&&rising?'買氣放大、':'';
 const momentum=(!rising&&p.momentum<=2)||(rising&&p.momentum>=3)?
  '從近期走勢看，'+force[p.momentum]:'代表'+demand+force[p.momentum];
 const volume='單日總成交量 '+dailyVolume(shares,true)+
  (shares===null?'。依日線計算，成交量':'，')+'是前五天平均的 '+p.ratio+' 倍，'+momentum+'。';
 const rest=[5,10,20].filter(n=>!p.favorable.includes(n));
 const flat=[p.favorable.length&&p.favorable.join('、')+' 天平均價'+(p.favorable.length>1?'都':'')+'會往上走',
  rest.length&&rest.join('、')+' 天平均價'+(rest.length>1?'都':'')+'不會上升'].filter(Boolean).join('，');
 const next=p.through?'看收盤能不能守住前 '+(p.newHigh?'20':'5')+' 天高點 '+price(p.newHigh?p.high20:p.high)+
  '；如果跌回去，就要留意突破沒站穩。':p.failed?'看收盤能不能重新站上前高 '+price(p.high)+'，盤中碰到一次還不夠。':
  '看收盤能不能'+(p.close>=p.ma5?'守住':'站回')+' 5 天平均價 '+price(p.ma5)+'。';
 const label=!p.through&&!p.failed&&p.close<p.ma5?'短線站回':'短線觀察';
 return {
  daily:['📖 日線觀察｜參考莎拉型態學',
   '▸ 今天怎麼走：','  '+day(date)+' '+explanation(p),
   '▸ 量和力道：','  '+volume,
   '▸ 均線怎麼看：','  假設下個交易日收平盤，'+flat+(p.cross?'，5 天均價也會超過 10 天均價':'')+'。'].join('\n'),
  risk:['▸ 假突破風險（'+riskNames[g.watch.level]+'）：','  '+watchText(p,g.watch),
   averageRisk(p,g,ma20)].join('\n'),
  short:'▸ 🔎 '+label+'：'+next
 };
}

export function stockLesson(raw,date,{report,name,site,trident,extra={}}={}){
 const p=verifiedPattern(raw,date);
 if(!p&&!report)return '';
 if(report&&(report.date!==date||raw.closeDate!==date||report.close!==raw.close))return '';
 const g=p&&describe('stock',p),life=lifeInfo(raw,date);
 const header=[];
 if(report)header.push('📌 '+name+' '+raw.stock+'｜'+date+' 盤後',
  '• 收盤 '+price(report.close)+'；漲跌 '+(report.change>=0?'+':'')+price(report.change)+'（'+report.pct.toFixed(2)+'%）',
  '• 5 天均價（MA5）'+fmt(report.ma5)+'｜20 天均價（MA20）'+fmt(report.ma20));
 const grade=p?p.score+' 分（'+g.grade+' 級）':'待核驗';
 const risk=p?riskNames[g.watch.level]:'待核驗';
 header.push('🏆 總評：莎拉老師型態 '+grade+'｜生命線'+life.trend+'｜假突破'+risk);
 if(g?.grade==='S')header.push('▸ S 級優先觀察，非即時買點。');
 const levels=['🧭 關鍵價位怎麼看（由高到低）',keyLevels(raw.close,trident,life,p&&g.watch.level!=='pending'?p.watch:null)];
 if(life.missing)levels.push('▸ '+life.missing+'。');
 if(extra.structure)levels.push('',extra.structure);
 const notes=p?dayNotes(p,g,raw,date,report?.ma20??raw.canonicalBars.slice(-20).reduce((n,b)=>n+b.close,0)/20):{
  daily:'📖 日線資料尚未核驗，暫不評分或判斷假突破風險。',
  risk:'▸ 假突破風險待核驗。',short:'▸ 🔎 短線觀察：資料不足，暫不判斷。'
 };
 const daily=[notes.daily,extra.market].filter(Boolean).join('\n\n');
 const reminder=['⚠️ 風險提醒',notes.risk,'','📋 下一個交易日觀察',notes.short,...(extra.next??[]),'',researchNotice];
 const footer=['📝 備註：分數不代表勝率，開盤後請自行確認。歷史均價未還原，除權息可能影響數值比較。'];
 if(site)footer.push('🔗 '+site);
 return stockCards(header.join('\n'),levels.join('\n'),daily,reminder.join('\n'),extra.institution,footer.join('\n'));
}
