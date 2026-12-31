/* V9.7.1 presentation and navigation. V9.7 scanner, eligibility and ranking are unchanged. */
(function(root){'use strict';
const doc=root.document;if(!doc)return;const base=new URL('./',doc.currentScript.src),E=root.ShitouMainForceLife97,S=root.ShitouMainForceScanner97,R=root.ShitouMainForceReport97,P=root.ShitouCostRanking971;
const $=id=>doc.getElementById(id),el=(tag,text,cls)=>{const n=doc.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
let snapshot=null,runController=null,revision=0,locked=[],selection=null,previewBusy=false;
function owned(){return root.ShitouLifeViewer94?.getState()?.pages?.some(p=>p.dataset.costLife97Audit||p.dataset.costRank971Audit);}
function invalidate(){revision++;selection=null;previewBusy=false;if(owned())root.closeInfographicPreviewV3328?.();if(owned()) {root.ShitouLifeViewer94?.reset();root.ShitouImageShareV1?.clear();}$('cost97Research')?.remove();if($('cost971Message'))$('cost971Message').textContent='';syncActions();}
function button(text,handler,cls){const b=el('button',text,cls);b.type='button';b.onclick=handler;return b;}
async function json(path,signal){const r=await fetch(new URL(path,base),{cache:'no-store',signal});if(!r.ok)throw Error(path+' 無法取得（HTTP '+r.status+'）');return r.json();}
function ready(){return !!snapshot?.completed&&!snapshot.stopped&&!runController&&/^\d{4}-\d\d-\d\d$/.test(snapshot.date||'')&&!!snapshot.snapshotId&&snapshot.counts?.unfinished===0;}
function syncActions(){for(const b of doc.querySelectorAll('[data-cost971-image]'))b.disabled=!ready()||previewBusy;const top=$('cost971ShowTop');if(top){top.hidden=!snapshot;top.disabled=!ready();}}
function busy(value){$('mainForceLifelineRun').disabled=value;if($('cost97Refresh'))$('cost97Refresh').disabled=value;$('mainForceLifelineRun').setAttribute('aria-busy',String(value));$('mainForceLifelineRun').textContent=value?'掃描中…':'開始盤後掃描';$('cost97Stop').hidden=!value;$('cost97Stop').disabled=!value;if(value){locked=['momentumScanButton','dayTradeScanButton','strongStockScanButton','restaurantRun','structureRun','macdPlusScanButton','lowBaseRun'].map(id=>[$(id),$(id)?.disabled]);for(const [b]of locked)if(b)b.disabled=true;}else{for(const [b,disabled]of locked)if(b)b.disabled=disabled;locked=[];}syncActions();}
function stat(value,label){const item=el('div',undefined,'cost971-stat');item.append(el('strong',String(value)),el('span',label));return item;}
function progress(r){const c=r.counts;$('cost97Status').textContent='正在掃描：已檢查 '+c.parsed+'／'+c.total+' 檔';$('cost971Date').textContent=r.date+'｜最新完成交易日';$('cost971Progress').replaceChildren(stat(c.newborn,'新生 K0'),stat(c.formal,'正式候選'));}
function fail(error){$('cost971Message').textContent='圖片尚未完成：'+(error?.message||error);}
function bound(x){if(!snapshot?.records?.includes(x)||x.date!==snapshot.date||x.proof?.snapshotId!==snapshot.snapshotId)throw Error('個股與目前掃描快照不一致，請重新開啟');}
async function preview(make,x=null){
 if(!ready()||previewBusy)return;invalidate();const token=revision,current=snapshot;previewBusy=true;selection=x;$('cost971Message').textContent='正在準備圖片…';syncActions();
 try{if(x)bound(x);await doc.fonts.ready;if(x)await root.ShitouLifeVisual972.ready(doc);if(token!==revision||current!==snapshot)return;const pages=make(current);if(!pages?.length)throw Error('沒有可顯示的報告頁面');if(token!==revision||current!==snapshot)return;const shown=await root.ShitouLifeViewer94.show(pages);if(token!==revision||current!==snapshot)return;if(!shown)throw Error($('life94Status')?.textContent||'圖片編碼或預覽未完成');$('cost971Message').textContent='圖片已備妥，可儲存或分享目前頁。';
 }catch(e){if(token===revision){if(owned())root.closeInfographicPreviewV3328?.();if(owned()) {root.ShitouLifeViewer94?.reset();root.ShitouImageShareV1?.clear();}fail(e);}}finally{if(token===revision){previewBusy=false;syncActions();}}
}
function images(x){return preview(()=>R.pages(x,{document:doc,visual:true}),x);}
function rankingImages(){return preview(current=>P.pages(current,{document:doc}));}
function card(x,rank=null){const view=P.stock(x),box=el('article',undefined,'cost97-card');box.dataset.code=x.code;if(x.formalCandidate)box.dataset.stockCode=x.code;box.dataset.eventId=x.eventId;box.dataset.snapshotId=x.proof?.snapshotId||'';if(rank)box.dataset.rank=String(rank);
 const head=el('div',undefined,'cost971-card-head');if(rank)head.append(el('span','TOP '+rank,'cost971-rank'));head.append(el('h3',x.name+'（'+x.code+'）'));box.append(head);
 const prices=el('div',undefined,'cost971-prices');const close=el('div');close.append(el('span','收盤'),el('strong',E.fmt(x.close)+' 元','cost97-price'));const line=el('div');line.append(el('span','K3 生命線'),el('strong',E.fmt(x.lifeLinePrice)+' 元','cost97-line'));prices.append(close,line);box.append(prices,el('p',view.distanceText,'cost971-distance'),el('p',view.risk+(view.mainRisk?'｜'+view.mainRisk:''),'cost97-warning'));
 box.append(el('p',x.grade+' 級研究　'+E.fmt(x.score)+'／100 分','cost971-score'),el('p',view.trend),el('p',view.conclusion,'cost971-conclusion'));
 const actions=el('div',undefined,'cost97-actions cost971-card-actions'),image=button('查看圖片報告',()=>images(x),'cost971-primary');image.dataset.cost971Image='stock';actions.append(image,button('完整個股研究',()=>research(x)));box.append(actions);return box;
}
function render(r){invalidate();snapshot=r;$('cost97Results').replaceChildren();const c=r.counts,completed=r.completed&&!r.stopped;
 $('cost97Status').textContent=r.stopped?'掃描已停止｜結果尚未完整':completed?'掃描完成':'掃描未完成';$('cost971Date').textContent=/^\d{4}-\d\d-\d\d$/.test(r.date||'')?r.date+' 盤後結果':'資料日期尚未核對';
 root.ShitouSelectionFunnelV940?.native(4,$('cost97Results'),r);
 const overview=el('div',undefined,'cost971-overview');overview.append(stat(c.formal,'正式候選'),stat(c.A+'/'+c.B+'/'+c.C,'A／B／C 級'),stat(c.insufficient,'資料不足'));$('cost971Progress').replaceChildren(overview);
 const top=el('section');top.id='cost971Top8';top.tabIndex=-1;const title=el('div',undefined,'cost971-ranking-head'),heading=el('div');heading.append(el('h3','主力生命線成本（多）｜TOP 8'),el('p','實際入選 '+(completed?r.top8.length:0)+' 檔'));const image=button('產生前八強圖片報告',rankingImages,'cost971-primary');image.id='cost971RankingImage';image.dataset.cost971Image='ranking';title.append(heading,image);top.append(title);
 top.append(el('p',r.fullMarketCertified&&completed?'本次全市場母體已完成核驗。':'排名僅代表已成功核驗的範圍，非完整全市場排名。','cost971-coverage'+(r.fullMarketCertified&&completed?'':' cost97-warning')));
 const list=el('div',undefined,'cost97-grid');list.id='cost971RankList';for(const [i,x]of (completed?r.top8:[]).entries())list.append(card(x,i+1));if(!list.childElementCount)list.append(el('p',completed?'本交易日沒有符合目前條件的股票。':'掃描尚未完成，不產生正式 TOP 8 排名。','cost971-empty'));top.append(list);$('cost97Results').append(top);
 const stats=el('details');stats.id='cost971Statistics';stats.append(el('summary','詳細掃描統計'));const dl=el('dl');for(const [label,key]of [['市場總母體','total'],['已解析','parsed'],['排除','excluded'],['產業符合','industryQualified'],['已深入掃描','deepScanned'],['日 K 判讀成功','successful'],['資料不足','insufficient'],['服務失敗','serviceFailed'],['未完成','unfinished'],['新生 K0','newborn'],['A 級','A'],['B 級','B'],['C 級','C'],['正式候選','formal'],['Top8 實際檔數','top8']])dl.append(el('dt',label),el('dd',String(c[key]??'未提供')));stats.append(dl,el('p','快照：'+r.snapshotId,'cost971-source'),el('p','資料來源：交易所完成日 K、官方商品與產業主檔。統計分屬不同階段，旗標可能重疊。','cost971-source'));$('cost97Results').append(stats);
 function group(title,rows){const d=el('details');d.append(el('summary',title+'（'+rows.length+'檔）'));const list=el('div',undefined,'cost97-grid');for(const x of rows)list.append(card(x));if(!rows.length)list.append(el('p','目前 0 檔。'));d.append(list);$('cost97Results').append(d);}
 group('A 級候選',r.groups.A);group('B 級候選',r.groups.B);group('C 級風險觀察',r.groups.C);group('全部新生 K0',r.newborn);
 const issues=r.records.filter(x=>x.kind==='SERVICE_FAILED'||x.kind==='INSUFFICIENT_DATA'||x.kind==='EXCLUDED'||x.missing?.length||x.excluded?.length),d=el('details');d.append(el('summary','資料不足及排除原因（'+issues.length+'檔）'));const issueList=el('ul');for(const x of issues)issueList.append(el('li',x.name+'（'+x.code+'）：'+([...(x.missing||[]),...(x.excluded||[])].join('；')||x.reason)));d.append(issueList);$('cost97Results').append(d);root.ShitouStockJumpV940?.decorate(4,$('cost97Results'),{...r,candidates:r.newborn.filter(x=>x.formalCandidate)});syncActions();
}
function download(blob,name){const u=URL.createObjectURL(blob),a=el('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}
async function research(x){invalidate();try{bound(x);}catch(e){fail(e);return;}const token=revision,current=snapshot;selection=x;const d=el('dialog');d.id='cost97Research';d.className='research-inline';d.append(el('h2',x.name+'（'+x.code+'）｜完整個股研究'),el('p',x.date+'｜收盤 '+E.fmt(x.close)+' 元；K3 生命線 '+E.fmt(x.lifeLinePrice)+' 元；'+P.distance(x)));
 const actions=el('div',undefined,'cost97-actions');actions.append(button('返回結果',()=>{d.close();invalidate();}),button('查看圖片報告',()=>{d.close();images(x);}),button('下載文字報告',()=>{if(current!==snapshot||token!==revision)return;download(new Blob([R.text(x)],{type:'text/plain;charset=utf-8'}),'石頭少爺_V9.7.1_'+x.code+'_'+x.date.replaceAll('-','')+'_研究報告.txt');}),button('開啟既有個股研究',()=>{d.close();invalidate();root.ShitouWorkspaceV831?.select('stock');$('stockInput').value=x.code;$('stockInput').dispatchEvent(new Event('input',{bubbles:true}));$('searchButton')?.click();}));d.append(actions);for(const f of R.fields(x)){const section=el('section');section.append(el('h3',P.asOfText(f.title)),el('p',P.asOfText(f.value)));d.append(section);}doc.body.append(d);d.addEventListener('cancel',()=>invalidate(),{once:true});d.showModal();}
// Cache identity includes the actual official history and liquidity inputs.
// Restore summary from records rather than duplicating row references: the
// image/report controls require the same record object in snapshot.records.
async function cacheFor(input){
 try{
  const c=S.context(input);
  if(!root.indexedDB||!root.crypto?.subtle||!input.liquidity||Object.keys(c.facts).length===0)return null;
  const digest=value=>root.ShitouOfficialResearchHistory.digest(JSON.stringify(value));
  const fingerprints=await Promise.all([digest(input.manifest),digest(input.liquidity),digest(input.calendar)]);
  if(![input.market.contentSha256,...fingerprints].every(x=>/^[a-f0-9]{64}$/.test(x||'')))return null;
  const module=await import(new URL('strategy-scan-cache-v932.mjs?v=V932-1',base).href);
  return {cache:module.createIndexedStrategyScanCache(root.indexedDB),meta:{date:c.target,strategy:4,ruleVersion:'V97-CORE-V957-liquidity-cache1',scope:'all',snapshotVersion:[input.market.contentSha256,...fingerprints].join(':'),params:{total:c.rows.length}},context:c};
 }catch(_){return null;}
}
function restoreCache(result,c){
 if(!result||result.date!==c.target||typeof result.snapshotId!=='string'||!result.snapshotId.startsWith(c.snapshotId+'|')||!Array.isArray(result.records)||result.records.length!==c.rows.length)return null;
 const expected=new Set(c.rows.map(r=>r.code)),seen=new Set();
 for(const row of result.records){
  if(!expected.has(row?.code)||seen.has(row.code)||row.date!==c.target||!['NEWBORN','NO_SIGNAL','EXCLUDED','INSUFFICIENT_DATA'].includes(row.kind))return null;
  if(row.kind==='NEWBORN'&&(row.proof?.snapshotId!==result.snapshotId||row.proof?.sha256!==c.manifest.stocks[row.code]?.sha256))return null;
  seen.add(row.code);
 }
 const r=E.summarize(result.records,{total:c.rows.length,completed:true,date:c.target,snapshotId:result.snapshotId});
 return {...r,startedAt:result.startedAt,finishedAt:result.finishedAt,stopped:false};
}
async function run({force=false}={}){
 if(runController||['momentumScanButton','dayTradeScanButton','strongStockScanButton','restaurantRun','structureRun','macdPlusScanButton','lowBaseRun'].some(id=>$(id)?.disabled))return;
 invalidate();snapshot=null;$('cost97Results').replaceChildren();$('cost971Progress').replaceChildren();$('cost971Date').textContent='正在核對最新完成交易日';$('cost971Message').textContent='';busy(true);runController=new AbortController();const controller=runController,timer=setTimeout(()=>{controller.abort();S.stop();},20*60*1000);$('cost97Status').textContent='正在核對全市場資料…';
 try{
 if(!force&&root.ShitouStrategyExtensionsV1?.loadBundle){
  const fast=new AbortController(),cancel=()=>fast.abort();
  controller.signal.addEventListener('abort',cancel,{once:true});const deadline=setTimeout(cancel,5500);
  try{
   const quick=await import(new URL('strategy-main-force-quick-v943.mjs?v=2',base).href);
   if(!fast.signal.aborted){
    const rank=await quick.loadMainForceQuick({base,signal:fast.signal,loadBundle:opts=>root.ShitouStrategyExtensionsV1.loadBundle(opts)});
    if(rank&&!fast.signal.aborted){
     quick.paintMainForceQuick(doc,$('cost97Results'),rank);
     $('cost971Date').textContent=rank.date+' 盤後結果';
     $('cost97Status').textContent='已讀取同日封存榜單，不必逐檔重掃。';
     return;
    }
   }
  }catch(_){/* Missing or invalid daily archive: retain the original scan. */}
  finally{clearTimeout(deadline);controller.signal.removeEventListener('abort',cancel);cancel();}
 }
 if(controller.signal.aborted)throw Error('掃描已停止');
 const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]),[market,manifest,index,liquidity]=await Promise.all([json('data/market/latest.json',signal),json('data/research/manifest.json',signal),json('data/index/TAIEX.json',signal),json('lifeline-liquidity-v97.json',signal).catch(()=>null)]);if(controller.signal.aborted)throw Error('掃描已停止');
 await import(new URL('strategy-liquidity-browser-v957.js?v=V9.57',base).href);
 const verifiedLiquidity=await root.ShitouLiquidityV957.ensure({market,date:market.tradeDateIso,signal});
 if(!verifiedLiquidity)throw Error('同日流動性資料尚未核驗，不顯示正式候選');
 const gateResult=r=>{
  if(!r)return r;
  const records=r.records.map(x=>{
   if(!x.formalCandidate)return x;
   const row=verifiedLiquidity.records[x.code]?.swing;
   if(row?.pass)return x;
   const missing=row?.status!=='FAIL';
   return {...x,formalCandidate:false,qualified:false,grade:'C',
    missing:[...(x.missing||[]),...(missing?['流動性資料尚未核對']:[])],
    excluded:[...(x.excluded||[]),...(!missing?[...(row.reasons||[])]:[])]};
  });
  return {...r,...E.summarize(records,{total:r.counts.total,completed:r.completed,date:r.date,snapshotId:r.snapshotId})};
 };
 const {scannerCalendar}=await import(new URL('calendar-coverage.mjs',base).href);
 const now=new Date();
 const input={market,manifest,calendar:scannerCalendar(index.tradingCalendar,now),liquidity,now};
 const cached=await cacheFor(input);
 if(controller.signal.aborted)throw Error('掃描已停止');
 if(cached&&!force){
  const hit=await cached.cache.read(cached.meta);
  if(controller.signal.aborted)throw Error('掃描已停止');
  const restored=restoreCache(hit?.result,cached.context);
  if(restored){render(gateResult(restored));$('cost97Status').textContent='已讀取 '+restored.date+' 同日快取｜'+(restored.fullMarketCertified?'全市場完整':'非完整市場排名');return;}
 }
 const r=await S.scan({...input,onProgress:progress,loadReport:async(item,{signal})=>{const response=await fetch(new URL('data/research/'+item.path+'?revision='+item.sha256,base),{cache:'no-store',signal});if(!response.ok)throw Error('官方歷史檔 HTTP '+response.status);const text=await response.text();if(await root.ShitouOfficialResearchHistory.digest(text)!==item.sha256)throw Error('官方日 K 的 SHA256 不符');return JSON.parse(text);}});if(cached&&!controller.signal.aborted&&r.completed&&!r.stopped&&r.counts.serviceFailed===0&&r.counts.unfinished===0){const payload={date:r.date,snapshotId:r.snapshotId,records:r.records,startedAt:r.startedAt,finishedAt:r.finishedAt};if(restoreCache(payload,cached.context))await cached.cache.write(cached.meta,{verified:true,status:r.fullMarketCertified?'complete':'partial-finalized',result:JSON.parse(JSON.stringify(payload))});}render(gateResult(r));
 }catch(e){$('cost97Status').textContent=controller.signal.aborted?'掃描已停止，未完成的範圍不列排名。':'資料尚未齊全，無法完成掃描：'+e.message;}finally{clearTimeout(timer);runController=null;busy(false);}
}
function install(){const host=$('mainForceLifelinePanel');if(!host||host.dataset.cost97)return;host.dataset.cost97='ready';host.classList.add('research-inline','cost971-panel');host.replaceChildren();host.append(el('h2','主力生命線成本（多）'),el('p','盤後找出剛形成多方 K0、靠近生命線的股票。','cost971-subtitle'));const actions=el('div',undefined,'cost97-actions'),runButton=button('開始盤後掃描',()=>run(),'cost971-primary');runButton.id='mainForceLifelineRun';const refresh=button('強制重掃',()=>run({force:true}));refresh.id='cost97Refresh';const stop=button('停止掃描',()=>{runController?.abort();S.stop();});stop.id='cost97Stop';stop.disabled=true;stop.hidden=true;const top=button('查看前八強',()=>{$('cost971Top8')?.scrollIntoView({block:'start',behavior:'smooth'});$('cost971Top8')?.focus({preventScroll:true});});top.id='cost971ShowTop';top.hidden=true;top.disabled=true;actions.append(runButton,refresh,stop,top);const date=el('p','尚未開始掃描','cost971-date');date.id='cost971Date';const status=el('p','選擇開始盤後掃描。');status.id='cost97Status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');const counters=el('div');counters.id='cost971Progress';const message=el('p',undefined,'cost97-warning');message.id='cost971Message';message.setAttribute('role','alert');const results=el('div');results.id='cost97Results';host.append(actions,date,status,counters,message,results,el('p','研究參考，非買賣建議。生命線不代表主力真實持股成本，也不是安全價；研究分數不是上漲機率。','cost971-disclaimer'));
 doc.addEventListener('click',e=>{if(e.target.closest('[data-filter]')||e.target.closest('[role="tab"]'))invalidate();});}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',install,{once:true});else install();root.ShitouMainForceUI97=Object.freeze({run,render,research,images,rankingImages,invalidate,getSnapshot:()=>snapshot,getSelection:()=>selection});
})(globalThis);
