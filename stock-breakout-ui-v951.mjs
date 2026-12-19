import {stockBreakout,verifiedPattern,verifiedStage,averageRisk,downside} from './stock-breakout-v951.mjs';
import {describe} from './pattern-guide-v948.mjs';

import {stockEntryLevels,stockEntryNotice} from './stock-entry-levels.mjs';

function price(value){
 if(!Number.isFinite(value)||value<=0)return '暫無';
 return value.toLocaleString('zh-TW',{minimumFractionDigits:Number.isInteger(value)?0:2,maximumFractionDigits:2})+' 元';
}

function entryPanel(el,levels){
 const panel=el('section','');
 panel.className='entry-levels';
 panel.setAttribute('aria-label','突破與回測的盤後參考價');
 for(const track of levels){
  const card=el('article','');
  // Preserve the shared wording: the global beginner glossary skips inline research.
  card.className='research-inline';
  card.dataset.entry=track.id;
  const prices=el('dl','');
  for(const [label,value] of [['買進觸發價',track.triggerPrice],['賣出停損參考價',track.stopPrice]]){
   const pair=el('div','');
   pair.append(el('dt',label),el('dd',price(value)));
   prices.append(pair);
  }
  card.append(el('strong',track.label),el('p',track.statusText),prices);
  if(track.confirmationText)card.append(el('p',track.confirmationText));
  panel.append(card);
 }
 panel.append(el('small',stockEntryNotice+' 這裡只提供參考，不會自動下單。'));
 return panel;
}

function lifeModel(raw,app){
 try{
  const core=app.ShitouKlineLife03;
  const input=core.withSource({code:raw.stock,name:raw.name,date:raw.closeDate,sourceBars:raw.dailySeries,
   completed:raw.completed,isComplete:raw.isComplete,validation:{technicalModelAvailable:true}},raw);
  const study=core.evaluate(input);
  if(study.state==='INSUFFICIENT_DATA')return null;
  return app.ShitouLifeVisual972.model(study,{source:raw});
 }catch{return null;}
}

// Reuse the signed daily archive even if the original quote came from a different feed.
export async function stockOutlook(app,code,date,close,market){
 const history=app.ShitouOfficialResearchHistory;
 const raw=history.get(code,date)??await history.load(code,{date,market});
 const pending=stockBreakout(null);
 if(raw.stock!==code||raw.closeDate!==date||raw.close!==close||market&&market!==raw.market||
    raw.dailySeries?.length<63)return pending;
 const p=verifiedPattern(raw,date);
 if(!p)return pending;
 const stage=verifiedStage(raw,date,app.ShitouUnifiedAnalysis);
 const status=stockBreakout(p,stage?.stage);
 const g=describe('stock',p),life=lifeModel(raw,app);
 const line=life&&!life.referenceOnly&&life.close===close&&life.lifecycleState==='SUPPORT_BROKEN'?life.line:null;
 const ma20=raw.canonicalBars.slice(-20).reduce((total,bar)=>total+bar.close,0)/20;
 const summary='莎拉老師型態 '+p.score+' 分（'+g.grade+' 級）'+(life?.trend?.label?'｜生命線'+life.trend.label:'');
 const notes=[status.detail,averageRisk(p,g,ma20,line).replace('▸ ','').replace('\n  ','')];
 if(status.weak){
  const t=app.tridentEngineV361?.(raw);
  const defense=downside(close,{support:t?.support?.value,preparatory:t?.preparatory?.value});
  if(defense)notes.push('下檔防守：'+defense);
 }
 return {...status,summary,notes,entryLevels:stockEntryLevels(stage),
  loadProgress:()=>import('./stock-pattern-progress-ui.mjs?v=1').then(m=>m.patternProgress(app,raw,p))};
}

export function mountBreakout(host,app,{progressHost,onProgress}={}){
 let active;
 function show(status){
  const doc=host.ownerDocument;
  const el=(tag,text)=>{const n=doc.createElement(tag);n.textContent=text;return n;};
  const title=el('strong',status.title);
  host.replaceChildren();
  if(status.summary){
   const summary=el('div','');
   for(const text of status.summary.split('｜'))summary.append(el('span',text));
   host.append(summary);
  }
  host.append(title);
  if(status.notes){
   const more=el('details','');
   more.append(el('summary','看突破狀態與風險提醒'),...status.notes.map(n=>el('p',n)));
   more.addEventListener('toggle',()=>{
    if(more.open&&host.getBoundingClientRect().bottom>app.innerHeight-165)
     host.scrollIntoView({block:'start',behavior:'instant'});
   });
   host.append(more);
  }else host.append(el('p',status.detail));
  host.append(entryPanel(el,status.entryLevels??stockEntryLevels(null)));
 }
 function renderProgress(view,busy=false){
  if(!progressHost)return;
  const el=(tag,text)=>{const n=host.ownerDocument.createElement(tag);n.textContent=text;return n;};
  const heading=el('h3','型態確認進度');
  progressHost.hidden=false;
  progressHost.replaceChildren(heading);
  if(busy)progressHost.append(el('p','正在核對同日盤後關卡…'));
  else if(!view||view.status==='unverified')progressHost.append(el('p','盤後資料待核對，不判定成敗。'));
  else{
   progressHost.append(el('p',view.date+' 盤後｜關卡及成交量'));
   const list=el('ul','');
   for(const text of view.lines)list.append(el('li',text));
   progressHost.append(list,el('small','型態確認是盤後觀察，不是 N 字目標測算，也不影響評分。'));
  }
 }
 return raw=>{
  if(!raw){
   active=null;host.hidden=true;host.replaceChildren();
   if(progressHost){progressHost.hidden=true;progressHost.replaceChildren();}
   onProgress?.(null);return;
  }
  if(active===raw)return;
  active=raw;
  renderProgress(null,true);onProgress?.(null);
  const code=String(raw.stock||raw.code);
  host.hidden=false;
  host.textContent='正在核對盤後突破狀態…';
  stockOutlook(app,code,raw.closeDate,raw.close,raw.market)
   .catch(()=>stockBreakout(null)).then(async status=>{
    if(active!==raw)return;
    show(status); // Optional #10 data must not delay existing reports or charts.
    if(!progressHost)return;
    const progress=await status.loadProgress?.().catch(()=>null);
    if(active!==raw)return;
    renderProgress(progress);
    onProgress?.(progress??null);
   });
 };
}
