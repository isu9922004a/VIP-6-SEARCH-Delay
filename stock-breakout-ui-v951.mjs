import {stockBreakout,verifiedPattern,verifiedStage,averageRisk,downside} from './stock-breakout-v951.mjs';
import {describe} from './pattern-guide-v948.mjs';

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
 return {...status,summary,notes};
}

export function mountBreakout(host,app){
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
 }
 return raw=>{
  if(!raw){active=null;host.hidden=true;host.replaceChildren();return;}
  if(active===raw)return;
  active=raw;
  const code=String(raw.stock||raw.code);
  host.hidden=false;
  host.textContent='正在核對盤後突破狀態…';
  stockOutlook(app,code,raw.closeDate,raw.close,raw.market)
   .catch(()=>stockBreakout(null)).then(status=>{if(active===raw)show(status);});
 };
}
