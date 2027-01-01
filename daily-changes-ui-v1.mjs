import {labelNumber} from './course-filters-v960.mjs';
import {loadDailyChanges,changePlanText,CHIPS_LABELS} from './daily-changes-v1.mjs';
const stateText={COMPARABLE:'兩日完整，可以比較',FIRST_SEEN:'首份完整基準（非新入榜）',PENDING:'部分或資料待核對',INCOMPARABLE:'規則或口徑不同，不能比較'};
const groups=[['added','今日新入榜','up'],['removed','今日移出榜','down'],['unchanged','仍在榜',''],['firstSeen','首次出現在股票母體（不是新入榜）','wait'],['leftUniverse','不在今日母體（不是移出策略）','wait'],['baseline','今日完整基準（不列新增）','wait'],['observed','部分已核對的原榜觀察（不是完整榜）','wait']];
const lots=n=>(n>0?'+':'')+(n/1000).toLocaleString('zh-TW',{maximumFractionDigits:3})+' 張';
export async function mountDailyChanges(doc,{readText=async p=>{
 const r=await fetch(new URL(p,doc.baseURI),{cache:'no-store',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('資料讀取尚未完成');return r.text();
},now=new Date()}={}){
 const host=doc.getElementById('change-results'),status=doc.getElementById('change-status'),search=doc.getElementById('change-search');
 if(!host||!status||!search)return null;
 const ver=globalThis.ShitouReleaseV50?.displayCode,stamp=doc.getElementById('change-release');
 if(stamp&&typeof ver==='string'&&/^V[0-9]+\.[0-9]+$/.test(ver)){stamp.textContent=ver;doc.title='每日變化｜石頭少爺 Agent '+ver;}
 const add=(parent,tag,text,cls)=>{const node=doc.createElement(tag);if(text!=null)node.textContent=text;if(cls)node.className=cls;parent.append(node);return node;};
 const view=await loadDailyChanges(readText,{now});
 if(!view){status.dataset.changeStatus='PENDING';status.textContent='最新完成交易日資料尚未核對，暫不顯示任何舊榜或變化。可稍後重新開啟本頁。';return null;}
 status.dataset.changeStatus='VERIFIED';status.textContent=view.previousDate+' → '+view.date+'｜盤後已核對資料｜14 套中 '+view.strategies.filter(s=>s.status==='COMPARABLE').length+' 套可比較；其餘不算新增或移除。';
 let tab='strategy',shown=30;
 const buttons=[...doc.querySelectorAll('[data-change-tab]')];
 const match=r=>{const s=search.value.trim();return !s||r.code.includes(s)||r.name.includes(s);};
 const card=(title,state)=>{const c=add(host,'article',null,'card');if(state)c.dataset.changeState=state;add(c,'h2',title);return c;};
 const stockLink=(parent,r)=>{const a=add(parent,'a',r.code+' '+r.name);a.href='./?stock='+encodeURIComponent(r.code);return a;};
 function stockGroup(c,s,[key,label,cls]){
  const rows=s[key].filter(match);if(!rows.length)return;
  const details=add(c,'details');if(search.value.trim()||['added','removed','observed','baseline'].includes(key)&&rows.length<=8)details.open=true;
  add(details,'summary',label+' '+rows.length+' 檔',cls);const list=add(details,'ul',null,'change-list');
  const current=!['removed','leftUniverse'].includes(key);
  for(const r of rows){const li=add(list,'li');stockLink(li,r);
   if(current)add(li,'span',s.id===14?'只提醒偏空風險，避免追多；不是放空指令。':changePlanText(r.plan),'plan');
   else add(li,'p','只說明名單變化，不沿用前日進場或停損價格。','sub');
  }
 }
 function render(){
  host.replaceChildren();buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.changeTab===tab)));
  if(tab==='strategy'){
   for(const s of view.strategies){
    const c=card(s.id+'｜'+labelNumber(s.id,s.name),s.status);add(c,'p',stateText[s.status],s.status==='COMPARABLE'?'':'wait');
    add(c,'p',s.reason,'reason');
    if(s.status==='COMPARABLE'){add(c,'p','新進榜 '+s.added.length+'｜移出 '+s.removed.length+'｜仍在榜 '+s.unchanged.length+'（全市場）');}
    else if(s.status==='FIRST_SEEN'||s.status==='INCOMPARABLE')add(c,'p','今日完整基準 '+s.currentCount+' 檔，不能說是新入榜。','sub');
    else if(s.observed.length)add(c,'p','部分已核對 '+s.observed.length+' 檔；完整入選檔數未知。','sub');
    for(const g of groups)stockGroup(c,s,g);
    if(search.value.trim()&&!groups.some(([k])=>s[k].some(match)))add(c,'p','未列出此股的已核對名單；不代表沒有入榜。','sub');
   }
  }else if(tab==='chips'){
   const x=view.institutional,rows=x.rows.filter(match);
   const c=card('最近兩個交易日法人轉向');add(c,'p','全市場共同樣本 '+x.coverage+'/'+x.universe+' 檔。');
   add(c,'p',x.reason+' 買賣超不代表持股變動，也不是主力進出場。','reason');
   if(x.status!=='VERIFIED'){add(c,'p','資料待核對，不判斷法人方向。','wait');return;}
   add(c,'p',search.value.trim()?('已列出符合查詢的轉向 '+rows.length+' 檔；沒有紀錄不代表無轉向。'):'共有 '+rows.length+' 檔出現至少一種法人由買轉賣或由賣轉買。');
   const list=add(c,'ul',null,'change-list');
   for(const r of rows.slice(0,shown)){const li=add(list,'li');stockLink(li,r);
    for(const t of r.turns)add(li,'p',CHIPS_LABELS[t.key]+'：'+lots(t.previousShares)+' → '+lots(t.currentShares)+'｜'+(t.direction==='BUY_REVERSAL'?'賣轉買':'買轉賣'),t.direction==='BUY_REVERSAL'?'up':'down');
   }
   if(shown<rows.length){const b=add(c,'button','顯示更多（還有 '+(rows.length-shown)+' 檔）');b.type='button';b.onclick=()=>{shown+=30;render();};}
  }else{
   for(const group of view.events.categories){const c=card(group.label,group.status==='VERIFIED'?'COMPARABLE':'PENDING');
    add(c,'p',(group.asOf?'官方資料截至 '+group.asOf+'｜':'')+group.reason,'reason');
    const list=add(c,'ul',null,'change-list');
    for(const r of group.rows.filter(match)){const li=add(list,'li');stockLink(li,r);add(li,'p',r.date+'｜'+r.text);const a=add(li,'a','查看官方資料來源');a.href=r.source;a.target='_blank';a.rel='noopener noreferrer';}
    if(!group.rows.filter(match).length)add(c,'p','未列出可核對紀錄；此處不是完整的未來事件行程。','sub');
   }
  }
 }
 for(const b of buttons)b.addEventListener('click',()=>{tab=b.dataset.changeTab;shown=30;render();});
 search.addEventListener('input',()=>{shown=30;render();});
 doc.getElementById('change-clear')?.addEventListener('click',()=>{search.value='';shown=30;render();});
 const params=new URL(doc.location?.href||doc.baseURI).searchParams,query=params.get('stock');
 if(/^\d{4}$/.test(query||''))search.value=query;
 if(['strategy','chips','events'].includes(params.get('tab')))tab=params.get('tab');
 render();return view;
}
if(typeof document!=='undefined')mountDailyChanges(document).catch(()=>{});
