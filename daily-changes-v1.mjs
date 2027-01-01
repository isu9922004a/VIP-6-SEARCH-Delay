// Read-only daily changes. No strategy, score, ranking or entry rule is changed.
import {latestRiskSession} from './market-risk-snapshot-v934.mjs';
import {STRATEGY_NAMES,COURSE_DEFS,labelNumber} from './course-filters-v960.mjs';

export const DAILY_CHANGES_SCHEMA='DAILY_CHANGE_RESEARCH_V1';
export const DAILY_SNAPSHOT_SCHEMA='DAILY_CHANGE_BASELINE_V1';
export const CHANGE_PATH='data/daily-changes/latest.json';
export const CHANGE_NAMES=Object.freeze(Object.fromEntries(Array.from({length:14},(_,i)=>[i+1,i<12?STRATEGY_NAMES[i+1]:COURSE_DEFS[i-12].name])));
export const STATES=Object.freeze(['COMPARABLE','FIRST_SEEN','PENDING','INCOMPARABLE']);
export const CHIPS_LABELS=Object.freeze({foreign:'外資',trust:'投信',dealer:'自營商',total:'三大法人合計'});
export const EVENT_LABELS=Object.freeze({EX_RIGHTS:'已公告除權息紀錄',MATERIAL:'官方重大訊息',EARNINGS:'財報／法說會公告'});
export const EVENT_URLS=Object.freeze({
 materialTWSE:'https://openapi.twse.com.tw/v1/opendata/t187ap04_L',
 materialTPEX:'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap04_O'
});
const rx=/^[a-f0-9]{64}$/;
export const hex=x=>typeof x==='string'&&rx.test(x);
export const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const pos=x=>Number.isFinite(x)&&x>0;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const name=x=>typeof x==='string'&&x.length>0&&x.length<=60&&!/[\r\n<>]/.test(x);
const text=x=>typeof x==='string'&&x.length>0&&x.length<=300&&!/[\r\n]/.test(x);
const code=x=>typeof x==='string'&&/^\d{4}$/.test(x);
export const identity=x=>code(x?.code)&&['TWSE','TPEX'].includes(x?.market)&&name(x.name);
export const stockKey=x=>x.market+':'+x.code;
export async function digestText(value){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
export async function sealChanges(core){return {...core,contentSha256:await digestText(JSON.stringify(core))};}
export async function verifySeal(doc){
 const {contentSha256,...core}=doc??{};
 return hex(contentSha256)&&await digestText(JSON.stringify(core))===contentSha256;
}
export function validPlan(p){
 if(p==null)return true;
 if(!['WAIT','NO_CHASE','CHECK','PENDING'].includes(p.actionState)||!text(p.reason)||
  !(p.originalNote==null||text(p.originalNote))||
  !['watchPrice','openingCautionPrice','stopPrice','triggerPrice'].every(k=>p[k]===null||pos(p[k]))||
  (p.triggerPrice!==null&&p.stopPrice!==null&&p.triggerPrice<=p.stopPrice)||
  p.actionState==='PENDING'&&['watchPrice','openingCautionPrice','stopPrice','triggerPrice'].some(k=>p[k]!==null)||
  p.actionState==='CHECK'&&(!pos(p.triggerPrice)||!pos(p.stopPrice)))return false;
 return true;
}
const rowsOk=a=>Array.isArray(a)&&a.length<=2500&&a.every(x=>identity(x)&&validPlan(x.plan))&&new Set(a.map(stockKey)).size===a.length;
const arrays=['added','removed','unchanged','firstSeen','leftUniverse','baseline','observed'];
export function compareCandidates(current,previous,currentUniverse,previousUniverse,reason=''){
 const id=current.id,name=CHANGE_NAMES[id],empty=Object.fromEntries(arrays.map(k=>[k,[]]));
 const result={id,name,status:'PENDING',currentCount:current.complete?current.rows.length:null,
  previousCount:previous?.complete?previous.rows.length:null,...empty,observed:current.complete?[]:current.rows,reason:reason||current.reason};
 if(!current.complete)return result;
 if(!previous?.complete)return {...result,status:'FIRST_SEEN',baseline:current.rows,reason:'沒有上一交易日的完整可比榜單；今日僅建立基準。'};
 if(current.rule!==previous.rule||current.scope!==previous.scope)return {...result,status:'INCOMPARABLE',baseline:current.rows,reason:'兩日策略規則或正式名單口徑不同，不能比較。'};
 const a=new Map(current.rows.map(r=>[stockKey(r),r])),b=new Map(previous.rows.map(r=>[stockKey(r),r]));
 const beforeUniverse=new Set(previousUniverse),todayUniverse=new Set(currentUniverse);
 return {...result,status:'COMPARABLE',reason:'兩日完整、同規則與同口徑的正式封存名單。',
   added:current.rows.filter(r=>!b.has(stockKey(r))&&beforeUniverse.has(stockKey(r))),
   removed:previous.rows.filter(r=>!a.has(stockKey(r))&&todayUniverse.has(stockKey(r))).map(({plan,...r})=>r),
   unchanged:current.rows.filter(r=>b.has(stockKey(r))),
   firstSeen:current.rows.filter(r=>!beforeUniverse.has(stockKey(r))),
   leftUniverse:previous.rows.filter(r=>!todayUniverse.has(stockKey(r))).map(({plan,...r})=>r)};
}
export function validSnapshot(p){
 return p?.schema===DAILY_SNAPSHOT_SCHEMA&&iso(p.date)&&hex(p.snapshotHash)&&hex(p.historyManifestHash)&&
 [p.liquiditySha256,p.priceSha256].every(h=>h===null||hex(h))&&
 Array.isArray(p.universeKeys)&&p.universeKeys.length>0&&p.universeKeys.length<=2500&&new Set(p.universeKeys).size===p.universeKeys.length&&
 p.universeKeys.every(k=>/^(?:TWSE|TPEX):\d{4}$/.test(k))&&Array.isArray(p.strategies)&&p.strategies.length===14&&
 p.strategies.every((s,i)=>s.id===i+1&&typeof s.complete==='boolean'&&typeof s.rule==='string'&&typeof s.scope==='string'&&text(s.reason)&&
 (s.sourceSha256===null||hex(s.sourceSha256))&&rowsOk(s.rows)&&s.rows.every(r=>p.universeKeys.includes(stockKey(r)))&&(!s.complete||hex(s.sourceSha256)));
}
function validStrategies(a){
 if(!Array.isArray(a)||a.length!==14)return false;
 return a.every((s,i)=>{
  if(s.id!==i+1||s.name!==CHANGE_NAMES[s.id]||!STATES.includes(s.status)||!text(s.reason)||
   ![s.currentCount,s.previousCount].every(n=>n===null||count(n))||!arrays.every(k=>rowsOk(s[k])))return false;
  const delta=s.added.length+s.removed.length+s.unchanged.length+s.firstSeen.length+s.leftUniverse.length;
  if(s.status==='COMPARABLE'){
   const keys=arrays.slice(0,5).flatMap(k=>s[k].map(stockKey));
   return count(s.currentCount)&&count(s.previousCount)&&keys.length===new Set(keys).size&&
   s.currentCount===s.added.length+s.unchanged.length+s.firstSeen.length&&s.previousCount===s.removed.length+s.unchanged.length+s.leftUniverse.length&&
   !s.baseline.length&&!s.observed.length&&[...s.removed,...s.leftUniverse].every(r=>r.plan==null);
  }
  if(delta)return false;
  if(s.status==='PENDING')return s.currentCount===null&&!s.baseline.length;
  return count(s.currentCount)&&s.baseline.length===s.currentCount&&!s.observed.length&&
   (s.status!=='INCOMPARABLE'||count(s.previousCount));
 });
}
function validInstitution(x){
 if(!x||!['VERIFIED','PENDING'].includes(x.status)||!count(x.coverage)||!count(x.universe)||x.coverage>x.universe||
  !Array.isArray(x.rows)||x.rows.length>x.coverage||!text(x.reason)||!rowsOk(x.rows))return false;
 if(x.status==='PENDING')return x.coverage===0&&!x.rows.length;
 if(!hex(x.sourceSha256)||x.coverage<1)return false;
 return x.rows.every(r=>Array.isArray(r.turns)&&r.turns.length>0&&r.turns.length<=4&&new Set(r.turns.map(t=>t.key)).size===r.turns.length&&
  r.turns.every(t=>Object.hasOwn(CHIPS_LABELS,t.key)&&Number.isSafeInteger(t.previousShares)&&Number.isSafeInteger(t.currentShares)&&
   t.previousShares!==0&&t.currentShares!==0&&Math.sign(t.previousShares)!==Math.sign(t.currentShares)&&
   t.direction===(t.currentShares>0?'BUY_REVERSAL':'SELL_REVERSAL')));
}
function eventSource(source,key){
 if(key==='MATERIAL'||key==='EARNINGS')return Object.values(EVENT_URLS).includes(source);
 try{const u=new URL(source);return u.protocol==='https:'&&!u.username&&!u.password&&
 (u.hostname==='www.twse.com.tw'&&u.pathname==='/rwd/zh/exRight/TWT49U'||
  u.hostname==='www.tpex.org.tw'&&/ex.?right/i.test(u.pathname));}catch{return false;}
}
function validEvents(x,date){
 if(!Array.isArray(x?.categories)||x.categories.length!==3)return false;
 return Object.keys(EVENT_LABELS).every((key,i)=>{
  const c=x.categories[i];
  return c?.key===key&&c.label===EVENT_LABELS[key]&&['VERIFIED','PARTIAL','PENDING'].includes(c.status)&&text(c.reason)&&
   (c.asOf===null||iso(c.asOf)&&c.asOf>=date)&&Array.isArray(c.rows)&&c.rows.length<=300&&
   (c.status==='PENDING'?c.rows.length===0:c.rows.every(r=>identity(r)&&iso(r.date)&&text(r.text)&&eventSource(r.source,key)&&hex(r.sourceSha256)&&
     (key==='EX_RIGHTS'?r.date<=date:r.date>=date&&r.date<=c.asOf)));
 });
}
export async function validateDailyChanges(doc,{date,previousDate,snapshotHash}={}){
 if(!doc||doc.schema!==DAILY_CHANGES_SCHEMA||!iso(date)||doc.date!==date||doc.previousDate!==previousDate||
  !iso(previousDate)||previousDate>=date||doc.snapshotHash!==snapshotHash||!hex(snapshotHash)||
  !(doc.previousSnapshotHash===null||hex(doc.previousSnapshotHash))||!hex(doc.currentBaselineSha256)||
  !(doc.previousBaselineSha256===null||hex(doc.previousBaselineSha256))||!validStrategies(doc.strategies)||
  !validInstitution(doc.institutional)||!validEvents(doc.events,date)||
  doc.strategies.some(s=>s.status==='COMPARABLE'&&!doc.previousBaselineSha256)||!await verifySeal(doc))return null;
 return doc;
}
export async function loadDailyChanges(readText,{now=new Date(),market}={}){
 try{
  const [index,calendar]=await Promise.all(['data/index/TAIEX.json','data/market/research-calendar.json'].map(async p=>JSON.parse(await readText(p))));
  const date=latestRiskSession(index.tradingCalendar,now);
  if(!date||index.symbol!=='TAIEX'||index.market!=='TWSE_INDEX'||index.completed!==true||index.closeDate!==date||
   index.tradingCalendar?.verified!==true||index.priceAdjustment?.verified!==true||index.priceAdjustment.basis!=='OFFICIAL_INDEX_LEVEL'||
   index.dailySeries?.at(-1)?.date!==date||index.dailySeries.at(-1).close!==index.close||
   calendar.schema!=='TW_RESEARCH_SESSIONS_V1'||calendar.verified!==true||calendar.source!=='https://www.twse.com.tw/exchangeReport/FMTQIK'||
   calendar.sourceSnapshotDate!==date||!hex(calendar.sourceSnapshotHash)||!Array.isArray(calendar.dates)||calendar.dates.length<2||
   calendar.dates.at(-1)!==date||calendar.dates.some((d,i)=>!iso(d)||i>0&&d<=calendar.dates[i-1]))return null;
  if(market&&(market.tradeDateIso!==date||market.contentSha256!==calendar.sourceSnapshotHash||market.marketCoverageReady!==true))return null;
  const raw=await readText(CHANGE_PATH);if(typeof raw!=='string'||raw.length>900000)return null;
  return validateDailyChanges(JSON.parse(raw),{date,previousDate:calendar.dates.at(-2),snapshotHash:calendar.sourceSnapshotHash});
 }catch{return null;}
}
const price=n=>Number.isFinite(n)?n.toLocaleString('zh-TW',{maximumFractionDigits:2})+' 元':'待核對';
const lots=n=>(n>0?'+':'')+(n/1000).toLocaleString('zh-TW',{maximumFractionDigits:3})+' 張';
export function changePlanText(p){
 if(!p||p.actionState==='PENDING')return '價位待核對，先不買；不猜停損。';
 const lines=[p.reason];
 if(p.watchPrice!=null)lines.push(p.watchMode==='RETEST'?'等股價拉回 '+price(p.watchPrice)+' 附近、收盤能守穩；這不是買點。':'等收盤高於 '+price(p.watchPrice)+'，成交量也要跟上；這不是買點。');
 if(p.triggerPrice!=null)lines.push((p.actionState==='NO_CHASE'?'舊計畫觀察價（僅回顧） ':'另看原個股波段觀察價 ')+price(p.triggerPrice)+'。'+(p.originalNote||'原條件仍需確認。'));
 if(p.openingCautionPrice!=null)lines.push('開盤達 '+price(p.openingCautionPrice)+' 以上先不要追。');
 lines.push(p.stopPrice!=null?'原防守參考 '+price(p.stopPrice)+'；若收盤跌破，原計畫失效。'+(p.actionState==='NO_CHASE'?'原風險未過，僅觀察、不當買點。':'')+'停損不保證成交。':'原防守價待核對，不自行設定買點。');
 return lines.join(' ');
}
const stateText={COMPARABLE:'兩日完整，可比較',FIRST_SEEN:'首份完整基準',PENDING:'資料不足／部分核驗',INCOMPARABLE:'口徑不同，暫不比較'};
const filter=(rows,c)=>c?rows.filter(r=>r.code===c):rows;
export function dailyChangesText(view,{code:stock,limit=4,tab='overview',page=1}={}){
 if(!view)return '每日變化｜最新完成交易日資料尚未核對，先不使用舊名單。';
 limit=Math.max(1,Math.min(6,Math.trunc(limit)||4));const c=code(stock)?stock:null;
 const lines=['每日變化｜'+view.previousDate+' → '+view.date+' 盤後',c?'個股 '+c+'｜只顯示這檔的已核對項目':'獨立觀察；不是買賣訊號，不更改原策略。'];
 const strategy=(s,detail)=>{
  lines.push(s.id+'｜'+labelNumber(s.id,s.name)+'：'+stateText[s.status]+(s.status==='COMPARABLE'?'（新 '+s.added.length+'／移 '+s.removed.length+'／留 '+s.unchanged.length+'）':s.status==='FIRST_SEEN'||s.status==='INCOMPARABLE'?'（今日基準 '+s.baseline.length+' 檔）':''));
  if(!detail)return;
  lines.push(s.reason);
  for(const [label,rows] of [['新入榜',s.added],['移出榜',s.removed],['仍在榜',s.unchanged],['新出現在母體，非新入榜',s.firstSeen],['已不在交易母體，非移出策略',s.leftUniverse],['今日基準，非新入榜',s.baseline],['部分已核對，非完整榜單',s.observed]]){
   const list=filter(rows,c);
   if(!list.length)continue;
   lines.push(label+' '+list.length+' 檔：'+list.slice(0,limit).map(r=>r.code+' '+r.name).join('、')+(list.length>limit?'，其餘見網頁。':''));
   if(!['移出榜','已不在交易母體，非移出策略'].includes(label)){
    if(c)for(const r of list.slice(0,1))lines.push(s.id===14?'轉弱警戒只作防追多，不是放空指令。':changePlanText(r.plan));
    else if(tab==='strategy'&&['新入榜','今日基準，非新入榜','部分已核對，非完整榜單'].includes(label)&&s.id!==14){const r=list[0];lines.push(r.code+' 價位提醒：'+changePlanText(r.plan));}
   }
  }
 };
 const selectedStrategies=tab==='strategy'&&!c?view.strategies.slice((Math.max(1,Math.min(4,Math.trunc(page)||1))-1)*4,Math.max(1,Math.min(4,Math.trunc(page)||1))*4):view.strategies;
 if(tab==='overview'||tab==='strategy'||c){
  if(tab==='overview'&&!c){const n=view.strategies.filter(s=>s.status==='COMPARABLE').length;lines.push('14 套中 '+n+' 套可比較；未核對的不算新增或移除。');}
  for(const s of selectedStrategies){
    if(c&&!arrays.some(k=>s[k].some(r=>r.code===c)))continue;
    strategy(s,tab==='strategy'||!!c);
  }
  if(c&&!selectedStrategies.some(s=>arrays.some(k=>s[k].some(r=>r.code===c))))lines.push('未列出此股已核對的榜單變化；部分策略資料不足，不代表沒有入榜。');
 }
 if(tab==='chips'||c||tab==='overview'){
  const x=view.institutional,rows=filter(x.rows,c);
  lines.push('法人轉向｜全市場 '+x.coverage+'/'+x.universe+' 檔已核對，屬共同樣本；'+(x.status==='VERIFIED'?(c?(rows.length?'此股出現已核對轉向。':'未列出此股已核對的法人轉向紀錄；不代表無轉向。'):rows.length+' 檔今日出現由買轉賣或由賣轉買。'):x.reason));
  if(tab==='chips'||c)for(const r of rows.slice(0,limit))lines.push(r.code+' '+r.name+'：'+r.turns.map(t=>CHIPS_LABELS[t.key]+' '+lots(t.previousShares)+' → '+lots(t.currentShares)+'（'+(t.direction==='BUY_REVERSAL'?'賣轉買':'買轉賣')+'）').join('；'));
  if(tab==='chips')lines.push('只比較相鄰兩個交易日的官方買賣超；零或資料缺漏不算反轉。買賣超不代表持股變動。');
 }
 if(tab==='events'||c||tab==='overview'){
  for(const group of view.events.categories){
   const rows=filter(group.rows,c);lines.push(group.label+'｜'+(group.asOf?'查詢／資料截至 '+group.asOf+'：':'')+group.reason);
   if((tab==='events'||c)&&rows.length)for(const r of rows.slice(0,limit))lines.push(r.date+' '+r.code+' '+r.name+'｜'+r.text.slice(0,100));
  }
 }
 return lines.join('\n');
}
