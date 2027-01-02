// V9.66 read-only presentation sidecar. Do not modify the original market engine,
// report renderer, strategy gates, ranking formulas or risk state.
import {indexRebound,reboundLine} from './rebound-v966.mjs';
import {calendarCovers} from './calendar-coverage.mjs';

export function verifiedMarketRebound(index,{now=new Date(),freshness=globalThis.ShitouMarketFreshness}={}){
 try{
  const date=index?.closeDate??null;
  if(!freshness||!Number.isFinite(+now))return indexRebound(null,date);
  const today=freshness.taipei(now).date;
  const state=freshness.historyStatus(index,now);
  // Fail closed on incomplete year coverage, missing expected session, or stale file.
  if(!calendarCovers(index?.tradingCalendar,today)||state.stale||state.expectedDate!==date)
   return indexRebound(null,date);
  return indexRebound(index,date);
 }catch{return indexRebound(null,index?.closeDate??null);}
}

export function installMarketRebound(doc=globalThis.document,root=globalThis){
 const host=doc?.getElementById('market-observations');
 if(!host||doc.getElementById('market-rebound-v966'))return null;
 const card=doc.createElement('section');
 card.id='market-rebound-v966';card.className='research-inline';
 card.setAttribute('aria-label','真假反彈判讀');card.setAttribute('aria-live','polite');
 const line=(tag,text)=>{const e=doc.createElement(tag);e.textContent=text;return e;};
 const heading=()=>line('strong','真假反彈判讀｜盤後日K');
 card.append(heading(),line('p','正在核對可比較的歷史均價…'));
 // Sibling rather than child: legacy market.js replaces its original observations.
 host.after(card);
 let pending=null,lastAttempt=0;
 function render(result){
  const dated=result.state!=='PENDING'&&result.date?'｜'+result.date+' 盤後':'';
  const headline=line('p',reboundLine(result)+dated);
  card.replaceChildren(heading(),headline,...result.details.slice(0,1).map(s=>line('p',s)));
  if(result.details.length>1){
   const detail=doc.createElement('details');
   detail.append(line('summary','看均價與判讀依據'),...result.details.slice(1).map(s=>line('p',s)));
   card.append(detail);
  }
  card.append(line('p','僅供盤後觀察，不預測明天一定漲跌；原大盤風險與關卡不變。'));
  card.dataset.reboundV966=result.state;
 }
 const refresh=()=>{
  if(pending)return pending;
  lastAttempt=Date.now();
  pending=Promise.resolve().then(async()=>{
   const f=root.ShitouMarketFreshness;
   if(!f?.getJSON)return indexRebound(null,null);
   const index=await f.getJSON(new URL('./data/index/TAIEX.json',doc.baseURI),{attempts:1,timeout:6000});
   return verifiedMarketRebound(index,{freshness:f});
  }).catch(()=>indexRebound(null,null)).then(render).finally(()=>{pending=null;});
  return pending;
 };
 doc.getElementById('market-refresh')?.addEventListener('click',refresh);
 const whenVisible=()=>{if(doc.visibilityState!=='hidden'&&Date.now()-lastAttempt>60000)void refresh();};
 root.addEventListener?.('focus',whenVisible);
 doc.addEventListener('visibilitychange',whenVisible);
 root.setInterval?.(whenVisible,300000);
 void refresh();
 return {card,refresh};
}
