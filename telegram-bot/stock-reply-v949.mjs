import {addSNRFooter955} from './snr-guide-v955.mjs';
import {postcloseContext} from '../postclose-context-v955.mjs';
import structureContext from '../structure-context-v1.js';
import {industryLabel} from './industry-label.mjs';
import {stockEntryLevels} from '../stock-entry-levels.mjs';
import {stockCards,researchNotice,stockStage,stockPrice,stockMean,missingStockWave,stockEntryLines} from './stock-postclose.mjs';
import {dailyVolume,volumeFromHistory} from '../daily-volume-v949.mjs';
import {verifiedPattern,stockBreakout,force,averageRisk} from '../stock-breakout-v951.mjs';
import {describe} from '../pattern-guide-v948.mjs';
import {stockLifeModel} from './stock-lifeline-v934.mjs';

export {averageRisk};
const positive=n=>Number.isFinite(n)&&n>0;
const price=stockPrice;
const day=date=>date.slice(5).replace('-','/');
function explanation(p){
 if(p.newHigh)return '收盤衝過 '+price(p.high20)+'（前 20 天最高價）。這次突破品質 '+p.parts[6]+'/15 分，目標價目前仍難估算。';
 if(p.failed)return '盤中碰到前五天高點 '+price(p.high)+'，收盤卻掉回來。買盤還沒守住這個價位。';
 if(p.through)return '收盤站上前五天高點 '+price(p.high)+'。'+(p.expands?'原本靠攏的均線開始往上分開。':'接下來要看能不能守住。');
 if(p.heldBreak)return '回到先前突破的價位附近，收盤仍在上方。先看這一帶能不能繼續撐住。';
 if(p.retest)return '回到 '+stockMean(5)+'附近，收盤又站回上方。';
 if(p.expands)return '原本靠攏的均線開始往上分開，但收盤還沒超過前五天高點 '+price(p.high)+'。';
 if(p.tight)return '收盤還沒超過前五天高點 '+price(p.high)+'，前一天的三條均線靠得很近。';
 return '近 10 天有 '+p.held+' 天收在 '+stockMean(5)+'或以上。前五天高點是 '+price(p.high)+'。';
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
  return {trend,line:m.line,k3,broken:m.lifecycleState==='SUPPORT_BROKEN',state:states[m.lifecycleState]||'仍待觀察'};
 }catch{return pending;}
}

// Sort raw prices, never display strings. Insert the close first for stable ties.
export function keyLevels(close,{pressure,support,preparatory}={},life={},w=null){
 const items=[];
 function add(label,value,note){
  if(positive(value))items.push({value,text:'▸ '+label+'：'+price(value)+'（'+note+'）'});
 }
 const active=positive(life.line)&&!life.historical;
 const delta=active?Math.round(close*100)-Math.round(life.line*100):null;
 add('📍 最新收盤價',close,!active?'當日收盤':delta===0?'與生命線同價':
  '比生命線'+(delta>0?'高 ':'低 ')+price(Math.abs(delta)/100));
 add('🔱 三叉戟壓力線',pressure,'往上靠近較容易遇到賣壓');
 add('🔱 三叉戟支撐線',support,'往下回檔的第一道支撐');
 add('🔱 三叉戟預備防線',preparatory,'支撐失守時的預備防線');
 const combined=active&&w&&!w.rejected&&!w.failed&&w.line===life.line;
 const high=w?'前 '+w.period+' 天高點':'';
 if(life.historical)add('歷史生命線',life.line,life.k3+' 基準 K 棒 K3，僅供參考');
 else if(active)add(combined?'🛡️ 生命線／防守價':'🛡️ 生命線',life.line,
  (life.k3?life.k3+' 基準 K 棒 K3；':'')+(combined?high+'，':'')+(life.state||'仍待觀察'));
 if(w&&!combined){
  const label=w.rejected?'未站穩的前高':w.failed?'❌ 原突破防守價':'突破防守價';
  const meaning=w.rejected?'盤中越過，收盤沒守住':w.failed?'曾跌破，這次突破失敗':
   w.streak>=2?'已連續兩天以上收在上方':'仍待確認站穩';
  add(label,w.line,day(w.date)+' 的'+high+'，'+meaning);
 }
 return items.sort((a,b)=>b.value-a.value).map(row=>row.text).join('\n');
}

function watchLines(p,watch){
 const w=p.watch;
 if(['none','pending'].includes(watch.level))return ['  '+watch.detail];
 const detail=watch.detail.replace(/^高風險。/,'')
  .replace(/(高點 |防守價 )([\d,.]+) 元/g,(_,label,value)=>label+price(Number(value.replaceAll(',',''))));
 if(w.rejected)return ['  '+detail];
 const held=w.streak>=2,line=price(w.line);
 const result=w.failed?detail:w.age?day(w.date)+' 突破前 '+w.period+' 天高點，防守價 '+line+'。':
  '這個交易日收盤站上前 '+w.period+' 天高點，防守價 '+line+'。';
 const status=held?'已連續兩天以上收在 '+line+'上方':'還沒連續兩天收在 '+line+'上方';
 const retest=w.retest===null?(held?'還沒':'也還沒')+'拉回到防守價（'+line+'）附近測試':
  w.retest?'拉回測試時成交量縮小':'拉回測試時成交量沒有縮小';
 const caution=(p.wick?'，放量後從高點回落':'')+(p.hot?'，短線偏熱':p.weakening?'，力道減弱':'');
 const progress='突破後觀察進度 '+w.age+'/3 天'+caution+'。';
 const volume=w.volume?'突破有成交量':'突破時成交量不足';
 const tracking=w.failed?volume+'。跌破前，'+status+'，'+retest+'；'+progress:
  volume+(w.volume===held?'，':'，但')+status+'，'+retest+'；'+progress;
 return ['  ・結果：'+result,'  ・細節：'+tracking];
}

function stockDownside(close,{support,preparatory}={}){
 if(!positive(support)||support>=close)return null;
 const pct=(support/close-1)*100;
 const spot=price(support)+'（'+(pct>-0.005?'跌幅不到 0.01%':pct.toFixed(2)+'%');
 return positive(preparatory)&&preparatory<support?
  '▸ 下檔：先守 '+spot+'，三叉戟支撐）；若收盤跌破，再留意 '+price(preparatory)+'預備防線。':
  '▸ 下檔：若收盤跌破 '+spot+'），留意三叉戟支撐失守。';
}
function dayNotes(p,g,raw,date,ma20,status,life,stage){
 const shares=volumeFromHistory(raw,date);
 const rising=p.close>raw.canonicalBars.at(-2).close;
 const demand=p.ratio>=1.25&&rising?'買氣放大、':'';
 const down=p.close<raw.canonicalBars.at(-2).close||p.close<raw.canonicalBars.at(-1).open;
 // Wording only: keep the pattern's momentum/stage and never mask a strengthening reading.
 const weak=(down||status.weak||stage==='BEAR'||stage==='FAILED')&&[2,5].includes(p.momentum);
 const weakText='買盤力道偏弱，目前尚未看到止跌轉強跡象';
 const momentum=weak?weakText:(!rising&&p.momentum<=2)||(rising&&p.momentum>=3)?
  '從近期走勢看，'+force[p.momentum]:'代表'+demand+force[p.momentum];
 const volume='單日總成交量 '+dailyVolume(shares,true)+
  (shares===null?'。依日線計算，成交量':'，')+'是前五天平均的 '+p.ratio+' 倍，'+momentum+'。';
 const rest=[5,10,20].filter(n=>!p.favorable.includes(n));
 const flat=[p.favorable.length&&p.favorable.map(stockMean).join('、')+(p.favorable.length>1?'都':'')+'會往上走',
  rest.length&&rest.map(stockMean).join('、')+(rest.length>1?'都':'')+'不會上升'].filter(Boolean).join('，');
 const next=p.through?'看收盤能不能守住前 '+(p.newHigh?'20':'5')+' 天高點 '+price(p.newHigh?p.high20:p.high)+
  '；如果跌回去，就要留意突破沒站穩。':p.failed?'看收盤能不能重新站上前高 '+price(p.high)+'，盤中碰到一次還不夠。':
  '看收盤能不能'+(p.close>=p.ma5?'守住':'站回')+' '+stockMean(5)+' '+price(p.ma5)+'。';
 const gap=(p.close/ma20-1)*100;
 const nearOldHigh=p.close>=ma20&&p.close<raw.canonicalBars.at(-2).close&&gap<5&&g.risk.startsWith('距上方最近的舊高');
 let riskNote=averageRisk(p,g,ma20,life.broken?life.line:null)
  .replace(/20 天平均價/g,stockMean(20)).replace('（乖離 0%）','（差距 0%）')
  .replace(/(生命線 )([\d,.]+) 元/g,(_,label,value)=>label+price(Number(value.replaceAll(',',''))));
 if(nearOldHigh){
  const where=p.close===ma20?'收盤與 '+stockMean(20)+'相同':'收盤比 '+stockMean(20)+'高出 '+(Math.abs(p.gap)||'不到 0.01')+'%';
  riskNote='▸ 留意上方壓力：\n  '+where+'，'+g.risk.replace(/，(?:留意回落|追高.*)$/,'')+'。接近前高壓力，反彈容易遇壓回落。';
 }else if(p.close<ma20)riskNote=riskNote.replace('▸ 均價位置提醒：','▸ 要小心續弱：').replace(/追高/g,'急著買');
 const risk=weak?riskNote.replace(force[p.momentum],weakText):riskNote;
 const label=!p.through&&!p.failed&&p.close<p.ma5?'短線站回':'短線觀察';
 return {
  daily:['📖 日線觀察｜參考莎拉型態學',
   '▸ 今天怎麼走：','  '+day(date)+' '+explanation(p),
   '▸ 量和力道：','  '+volume,
   '▸ 均線怎麼看：','  假設下個交易日收平盤，'+flat+(p.cross?'，'+stockMean(5)+'也會超過 '+stockMean(10):'')+'。'].join('\n'),
  risk:['▸ '+status.label+'：',...(g.watch.level==='none'?['  '+status.detail]:watchLines(p,g.watch)),
   risk].join('\n'),
  short:'▸ 🔎 '+label+'：'+next
 };
}

export function stockLesson(raw,date,{report,name,site,trident,extra={}}={}){
 const p=verifiedPattern(raw,date);
 if(!p&&!report)return '';
 if(report&&(report.date!==date||raw.closeDate!==date||report.close!==raw.close))return '';
 const g=p&&describe('stock',p),life=lifeInfo(raw,date);
 if(p&&extra.onRating)extra.onRating({score:p.score,grade:g.grade,risk:g.watch?.level});
 const header=[];
 if(report)header.push('📌 '+raw.stock+' '+name+industryLabel(extra.industry)+'｜'+date+' 盤後',
  '• 收盤 '+price(report.close)+'；漲跌 '+(report.change>=0?'+':'')+price(report.change)+'（'+report.pct.toFixed(2)+'%）',
  '• '+stockMean(5)+' '+price(report.ma5)+'｜'+stockMean(20)+' '+price(report.ma20));
 const grade=p?p.score+' 分（'+g.grade+' 級）':'待核驗';
 const verified=p&&(!extra.entryLevels||(!extra.stage&&p.watch===null))?stockStage(raw,date):null;
 const stage=extra.stage??verified?.stage;
 const status=stockBreakout(p,p?.watch===null?stage:null);
 header.push('🏆 總評：莎拉老師型態 '+grade+'｜生命線'+life.trend+'｜'+status.title.replace(/^🔴/,'⚠️'));
 if(g?.grade==='S')header.push('▸ S 級優先觀察，非即時買點。');
 if(extra.longPlan){
  const card=extra.longPlan;
  header.push('','📋 當沖做多｜'+card.status,...(card.priceLine?[card.priceLine]:[]),card.detail,...(card.plan?.lines??[]));
 }
 header.push('',...stockEntryLines(extra.entryLevels??stockEntryLevels(verified)));
 if(extra.fundamental?.length)header.push('',...extra.fundamental);
 const levels=['🧭 關鍵價位怎麼看（由高到低）',keyLevels(raw.close,trident,life,p&&g.watch.level!=='pending'?p.watch:null)];
 if(life.missing)levels.push('▸ '+life.missing+'。');
 levels.push('',extra.structure||missingStockWave);
 const notes=p?dayNotes(p,g,raw,date,report?.ma20??raw.canonicalBars.slice(-20).reduce((n,b)=>n+b.close,0)/20,status,life,stage):{
  daily:'📖 日線資料尚未核驗，暫不評分或判斷假突破風險。',
  risk:'▸ '+status.label+'：\n  '+status.detail,short:'▸ 🔎 短線觀察：資料不足，暫不判斷。'
 };
 const context=postcloseContext(raw,{rangeResearch:structureContext.confirmationResearch(raw)});
 const daily=[notes.daily,extra.market,'🧭 走勢品質（僅供觀察）\n'+context.lines.join('\n')].filter(Boolean).join('\n\n');
 const reminder=['⚠️ 風險提醒',notes.risk,...(extra.longContext?.lines?.length?['','盤後做多風險觀察｜'+date,...extra.longContext.lines]:[]),'','📋 下一個交易日觀察',notes.short,...(extra.next??[]),stockDownside(raw.close,trident),'',researchNotice].filter(x=>x!==null);
 const footer=['📝 備註：分數不代表勝率，開盤後請自行確認。歷史均價未還原，除權息可能影響數值比較。'];
 if(site)footer.push('🔗 '+site);
 return addSNRFooter955(stockCards(header.join('\n'),levels.join('\n'),daily,reminder.join('\n'),extra.institution,footer.join('\n')));
}
