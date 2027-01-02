import {latestRiskSession} from './market-risk-snapshot-v934.mjs';
import {verifiedPriceRelease,stockConclusion,pendingConclusion} from './price-window.mjs';
import {loadEntryLight,beginnerEntryHint} from './stock-entry-hint-v964.mjs';
import {lifeLineSignal} from './stock-lifeline-signal-v1.mjs';
import {loadLongHistory,longHistoryLines,longHistoryCompact,verifiedLongHistoryRecord} from './stock-long-history-v964.mjs';
import {buildDirectionCheck,loadDirectionFlow} from './stock-direction-v963.mjs';
import {createStockRebound,reboundLine} from './rebound-v966.mjs';
import {stockBreakout,verifiedPattern,verifiedStage,averageRisk,downside} from './stock-breakout-v951.mjs';
import {describe} from './pattern-guide-v948.mjs';

import {stockEntryLevels,stockEntryNotice} from './stock-entry-levels.mjs';
import {describeSwingPullbackProgress} from './swing-pullback-progress-v1.mjs?v=V9.53-B2PROG1';

const stockRebound=createStockRebound(verifiedLongHistoryRecord);
function price(value){
 if(!Number.isFinite(value)||value<=0)return '暫無';
 return value.toLocaleString('zh-TW',{minimumFractionDigits:Number.isInteger(value)?0:2,maximumFractionDigits:2})+' 元';
}

function entryPanel(el,levels,progress){
 const panel=el('section','');
 panel.className='entry-levels';
 panel.setAttribute('aria-label','波段價位（1～5 個交易日）');
 const title=el('h3','波段價位｜1～5 個交易日');title.className='entry-plan-heading';
 panel.append(title);
 for(const track of levels){
  const card=el('article','');
  // Preserve the shared wording: the global beginner glossary skips inline research.
  card.className='research-inline';
  card.dataset.entry=track.id;
  const prices=el('dl','');
  const observation=track.statusText.startsWith('只是觀察價');
  const fields=observation?[['觀察價',track.triggerPrice],['失效參考',track.stopPrice]]:
   [['買進觸發價',track.triggerPrice],['賣出停損參考價',track.stopPrice]];
  for(const [label,value] of fields){
   const pair=el('div','');
   pair.append(el('dt',label),el('dd',price(value)));
   prices.append(pair);
  }
  card.append(el('strong',track.label),el('p',track.statusText),el('p',track.actionText||''),prices);
  if(track.confirmationText)card.append(el('p',track.confirmationText));
  panel.append(card);
 }
 const checkpoint=el('section','');
 checkpoint.className='swing-pullback-progress research-inline';
 checkpoint.dataset.pullbackProgress=progress.state;
 checkpoint.setAttribute('aria-label','波段回測進度');
 const notice=el('p',progress.notice);notice.className='pullback-disclaimer';
 checkpoint.append(el('strong','回測進度｜'+progress.title),el('p',progress.detail),notice);
 panel.append(checkpoint);
 panel.append(el('small',stockEntryNotice+' 波段等收盤確認。這裡只提供參考，不會自動下單。'));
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

// Only use sessions covered by the stock's manifest-bound official archive.
export function verifiedSwingPullbackProgress(history,raw){
 const unknown=()=>describeSwingPullbackProgress();
 try{
  const date=raw.closeDate,proof=history.proof(raw),calendar=raw.tradingCalendar;
  if(!proof||proof.date!==date||proof.code!==raw.stock||proof.market!==raw.market||
     !/^[a-f0-9]{64}$/.test(proof.sha256)||raw.completed!==true||raw.isComplete!==true||
     raw.suspended===true||raw.corporateActionUnresolved||raw.volumeUnit!=='shares'||
     raw.priceAdjustment?.verified!==true||raw.priceAdjustment.basis!=='UNADJUSTED_OFFICIAL_OHLC'||
     raw.dailySeriesMeta?.lastDate!==date||raw.dailySeriesMeta?.onlyCompletedBars!==true||
     calendar?.verified!==true||!Array.isArray(calendar.dates))return unknown();
  const end=calendar.dates.indexOf(date),days=calendar.dates.slice(end-5,end+1);
  const bars=raw.canonicalBars.slice(-6),daily=raw.dailySeries.slice(-6);
  if(end<5||bars.length!==6||daily.length!==6||bars.at(-1).close!==raw.close||
     bars.some((bar,i)=>bar.date!==days[i]||!['date','open','high','low','close','volume'].every(key=>bar[key]===daily[i][key])))return unknown();
  return describeSwingPullbackProgress({date,bars});
 }catch{return unknown();}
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
 const proof=history.proof?.(raw);
 const loadConclusion=async()=>{
  if(!app.fetch||!proof)return pendingConclusion();
  const readText=async path=>{
   const response=await app.fetch(new URL(path,app.document.baseURI),{cache:'no-store',signal:AbortSignal.timeout(6000)});
   if(!response.ok)throw Error('COVERAGE');
   return response.text();
  };
  const [cal,index]=await Promise.all(['data/market/research-calendar.json','data/index/TAIEX.json'].map(async path=>JSON.parse(await readText(path))));
  if(index.symbol!=='TAIEX'||index.completed!==true||index.closeDate!==date||index.tradingCalendar?.verified!==true||
     latestRiskSession(index.tradingCalendar)!==date)return pendingConclusion();
  if(!cal.verified||cal.sourceSnapshotDate!==date||cal.dates.at(-1)!==date||!/^[a-f0-9]{64}$/.test(cal.sourceSnapshotHash))return pendingConclusion();
  const release=await verifiedPriceRelease(readText,{date,snapshotHash:cal.sourceSnapshotHash});
  const view=stockConclusion(raw,proof,release);
  const entryItem=release?.records?.[code];
  const lightPromise=view.state==='RESEARCH_ONLY'&&view.canSimulate?loadEntryLight(readText,{raw,proof,release,snapshotHash:cal.sourceSnapshotHash}):Promise.resolve(null);
  view.lifeLineSignalPromise=lightPromise.then(light=>lifeLineSignal({raw,proof,release,life,light}));
  view.entryHintPromise=lightPromise.then(light=>beginnerEntryHint({raw,guard:entryItem?.entryGuard,levels:stockEntryLevels(stage),light,eligibleEvidence:view.state==='RESEARCH_ONLY'&&view.canSimulate}));
  view.longHistoryPromise=loadLongHistory(readText,{raw,proof,snapshotHash:cal.sourceSnapshotHash,historyManifestHash:release?.historyManifestHash});
  view.reboundPromise=view.longHistoryPromise.then(longHistory=>stockRebound({raw,proof,release,longHistory,snapshotHash:cal.sourceSnapshotHash,view}));
  view.directionPromise=Promise.all([loadDirectionFlow(readText,{raw,proof,snapshotHash:cal.sourceSnapshotHash}),view.longHistoryPromise])
   .then(([flow,longHistory])=>buildDirectionCheck({raw,proof,release,flow,longHistory,snapshotHash:cal.sourceSnapshotHash}));
  // Share only this stock's verified 26 sessions. Never fetch a second release
  // for the chart or infer adjustment coverage from the full unadjusted archive.
  if(view.state==='RESEARCH_ONLY')view.priceWindow={
   code,date,record:release.records[code],bars:raw.canonicalBars.slice(-26)
  };
  return view;
 };
 return {...status,summary,notes,loadConclusion,entryLevels:stockEntryLevels(stage),swingPullback:verifiedSwingPullbackProgress(history,raw),
  loadLongContext:()=>{const proof=history.proof?.(raw);return proof?.date===date&&proof.code===raw.stock&&proof.market===raw.market&&/^[a-f0-9]{64}$/.test(proof.sha256)?import('./stock-daytrade-pricecards-ui.mjs?v=V9.57-LIQUIDITY1').then(m=>m.readStockLongContext(app,raw)):null;},
  loadProgress:()=>import('./stock-pattern-progress-ui.mjs?v=V9.55-CONTEXT1').then(m=>m.patternProgress(app,raw,p))};
}

export function mountBreakout(host,app,{progressHost,onProgress,onPriceWindow,onLifeLineSignal,showDaytrade=false}={}){
 let active;
 function show(status,daytrade){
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
  const reboundHost=el('section','');reboundHost.className='research-inline';
  reboundHost.setAttribute('aria-label','真假反彈判讀');reboundHost.setAttribute('aria-live','polite');
  const reboundHeading=el('h3','真假反彈判讀｜盤後日K');
  reboundHost.append(reboundHeading,el('p','正在核對可比較的歷史均價…'));host.append(reboundHost);
  const directionHost=el('section','');
  directionHost.className='stock-direction-v963 research-inline';
  directionHost.setAttribute('aria-label','多空三項確認');
  directionHost.setAttribute('aria-live','polite');
  const directionHeading=el('h3','多空三項確認');
  directionHost.append(directionHeading,el('p','正在核對同日動能、趨勢與法人資料…'));
  host.append(directionHost);
  const longHost=el('section','');longHost.className='research-inline stock-long-history-v964';
  longHost.setAttribute('aria-label','長期強弱白話診斷');longHost.setAttribute('aria-live','polite');
  const longHeading=el('h3','長期強弱白話診斷');
  longHost.append(longHeading,el('p','正在核對較長歷史行情與同產業資料…'));host.append(longHost);
  if(status.notes){
   const more=el('details','');
   more.append(el('summary','看突破狀態與風險提醒'),...status.notes.map(n=>el('p',n)));
   more.addEventListener('toggle',()=>{
    if(more.open&&host.getBoundingClientRect().bottom>app.innerHeight-165)
     host.scrollIntoView({block:'start',behavior:'instant'});
   });
   host.append(more);
  }else host.append(el('p',status.detail));
  const hintHost=el('section','');hintHost.className='research-inline';
  hintHost.setAttribute('aria-label','新手進場提示');hintHost.setAttribute('aria-live','polite');
  const hintHeading=el('h3','新手進場提示｜買進時機確認卡');
  hintHost.append(hintHeading,el('p','正在核對今日條件與隔日觀察價…'));host.append(hintHost);
  if(daytrade)host.append(daytrade);
  host.append(entryPanel(el,status.entryLevels??stockEntryLevels(null),status.swingPullback??describeSwingPullbackProgress()));
  const educational=el('section','');educational.className='research-inline';
  educational.setAttribute('aria-label','個股盤後結論');
  educational.setAttribute('aria-live','polite');
  const heading=el('h3','個股盤後結論');
  educational.append(heading,el('p','正在核對 26 個交易日的價格…'));
  const current=active;
  Promise.resolve(status.loadConclusion?.()).catch(()=>null).then(value=>{
   if(current!==active)return;
   const education=value??pendingConclusion();
   Promise.resolve(education.reboundPromise).catch(()=>null).then(result=>{
    if(current!==active)return;
    reboundHost.dataset.reboundV966=result?.state??'PENDING';
    const details=el('details','');details.append(el('summary','看下一個關卡與均價'),...(result?.details??[]).map(line=>el('p',line)));
    reboundHost.replaceChildren(reboundHeading,el('p',reboundLine(result)),...(result?.details?.length?[details]:[]),el('p','只看盤後走勢，非買賣訊號；進場、追高警戒及停損仍依下方原計畫。'));
   });
   Promise.resolve(education.directionPromise).catch(()=>null).then(result=>{
   if(current!==active)return;
   const direction=result??buildDirectionCheck();
   directionHost.dataset.directionV963=direction.summary.state;
   const cards=el('div','');cards.className='stock-direction-grid-v963';
   [direction.momentum,direction.trend,direction.chips].forEach((axis,i)=>{
    const panel=el('div','');panel.className='stock-direction-card-v963';
    panel.dataset.directionState=axis.state;
    const [head,...body]=direction.lines[i].split('：');
    panel.append(el('strong',head),el('p',body.join('：')));
    cards.append(panel);
   });
   const aggregate=el('p',direction.lines[3]);aggregate.className='stock-direction-summary-v963';
   directionHost.replaceChildren(directionHeading,cards,aggregate);
   Promise.resolve(education.longHistoryPromise).catch(()=>null).then(value=>{
    if(current!==active)return;
    const details=el('details','');
    const lines=longHistoryLines(value),compact=longHistoryCompact(value);
    details.append(el('summary','看一年高點、相對強度與產業排名'),...lines.map(line=>el('p',line)));
    longHost.dataset.longHistoryV964=value?'VERIFIED':'PENDING';
    longHost.replaceChildren(longHeading,el('p',compact||lines[0]),details);
   });
   });
   Promise.resolve(education.entryHintPromise).catch(()=>null).then(value=>{
    if(current!==active)return;
    const hint=value??beginnerEntryHint();
    hintHost.dataset.entryHintV964=hint.state;hintHost.replaceChildren(hintHeading,...hint.lines.map(line=>el('p',line)));
   });
   educational.dataset.educationV961=education.state;
   educational.replaceChildren(heading,...education.lines.map(line=>el('p',line)));
   if(education.canSimulate){
    const link=el('a','試算隔日開盤價 →');
    link.href='./entry-check.html?code='+encodeURIComponent(current.stock||current.code);
    educational.append(link);
   }
   onPriceWindow?.(education.priceWindow??null);
   Promise.resolve(education.lifeLineSignalPromise).then(value=>{
    if(current===active)onLifeLineSignal?.(value??null);
   }).catch(()=>{if(current===active)onLifeLineSignal?.(null);});
  });
  host.append(educational);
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
   if(view.context?.lines?.length){const context=el('ul','');for(const line of view.context.lines)context.append(el('li',line));
    progressHost.append(el('h4','走勢品質、箱型與支撐壓力'),context);}
  }
 }
 return raw=>{
  if(!raw){
   active=null;host.hidden=true;host.replaceChildren();
   if(progressHost){progressHost.hidden=true;progressHost.replaceChildren();}
   onProgress?.(null);onPriceWindow?.(null);onLifeLineSignal?.(null);return;
  }
  if(active===raw)return;
  active=raw;
  renderProgress(null,true);onProgress?.(null);onPriceWindow?.(null);onLifeLineSignal?.(null);
  const code=String(raw.stock||raw.code);
  host.hidden=false;
  host.textContent='正在核對盤後突破狀態…';
  let daytrade;
  if(showDaytrade){
   daytrade=host.ownerDocument.createElement('section');
   daytrade.className='stock-daytrade-pricecards';
   daytrade.setAttribute('aria-label','下一個交易日當沖價位');
   daytrade.setAttribute('aria-live','polite');
   daytrade.textContent='當沖價位｜正在核對同日榜單…';
   void import('./stock-daytrade-pricecards-ui.mjs?v=V9.57-LIQUIDITY1').then(async m=>{
    const views=await m.readStockDaytradeCards(app,raw);
    if(active===raw)m.renderStockDaytradeCards(daytrade,views,{date:raw.closeDate});
   }).catch(error=>{console.warn('當沖價位元件暫未載入',error?.message);if(active===raw)daytrade.textContent='當沖價位｜同日資料尚未核驗，不沿用舊榜。';});
  }
  stockOutlook(app,code,raw.closeDate,raw.close,raw.market)
   .catch(()=>stockBreakout(null)).then(async status=>{
    if(active!==raw)return;
    show(status,daytrade);
    Promise.resolve(status.loadLongContext?.()).then(view=>{
      if(active!==raw||!view?.lines?.length)return;
      const node=host.ownerDocument.createElement('section');node.className='research-inline';
      node.setAttribute('aria-label','盤後做多風險觀察');
      const heading=host.ownerDocument.createElement('h3');heading.textContent='盤後做多風險觀察｜'+view.date;node.append(heading);
      for(const line of view.lines){const p=host.ownerDocument.createElement('p');p.textContent=line;node.append(p);}
      host.append(node);
    }).catch(()=>{});
    // Optional #10 data must not delay existing reports or charts.
    if(!progressHost)return;
    const progress=await status.loadProgress?.().catch(()=>null);
    if(active!==raw)return;
    renderProgress(progress);
    onProgress?.(progress??null);
   });
 };
}
