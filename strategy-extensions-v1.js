/* Mount independent strategy hosts before the new UI modules install. */
(function(root){'use strict';const d=root.document;if(!d||root.ShitouStrategyExtensionsV1)return;const main=d.querySelector('main.container');if(!main)return;
const panel=d.createElement('section');panel.id='mainForceLifelinePanel';panel.className='panel';main.append(panel);
async function loadBundle({verifiedScan=false,signal,bind=true}={}){
 const read=async path=>{const r=await fetch(new URL(path,d.baseURI),{cache:'no-store',signal});if(!r.ok)throw Error('資料未取得 '+path);return r;};
 const [market,manifestText,index]=await Promise.all([read('data/market/latest.json').then(r=>r.json()),read('data/research/manifest.json').then(r=>r.text()),read('data/index/TAIEX.json').then(r=>r.json())]);
 const manifest=JSON.parse(manifestText);
 const date=root.ShitouMainForceLife97.latestSession(index.tradingCalendar,new Date());
 root.ShitouOfficialResearchHistory.inspectManifest(manifest,date);
 if(market.marketCoverageReady!==true||market.tradeDateIso!==date||manifest.snapshotContentSha256!==market.contentSha256||!Array.isArray(market.rows)||market.rows.length!==manifest.universe||new Set(market.rows.map(x=>x.code)).size!==market.rows.length||market.sourceMeta?.twseCompanies?.status!==200||market.sourceMeta?.tpexCompanies?.status!==200)throw Error('完成日、完整市場或官方來源尚未對齊');
 const rows=market.rows,map=new Map(rows.map(q=>[q.code,{...q,quoteDate:date,volumeUnit:'shares'}])),sectorMap=new Map(rows.map(q=>[q.code,{industryCode:q.industryCode,industryName:q.industryName,industry:q.industry}]));
 const meta={total:rows.length,targetTradeDate:date,completedTradeDate:date,expectedTradeDate:date,twseQuoteDate:date,tpexQuoteDate:date,marketCoverageReady:true,industryCoverageReady:rows.every(q=>!root.ShitouRestaurantCore.ordinary(q.code,q)||q.industryCode&&q.industryName),snapshotTimelinessReady:true,snapshotContentSha256:market.contentSha256,exclusionCoverageReady:market.exclusionStatus?.ready===true,exclusionDate:market.exclusionStatus?.date,marketCalendar:market.marketCalendar};
 const bundle={map,sectorMap,meta,snapshotRows:rows.length,exclusionStatus:market.exclusionStatus,source:'已核驗官方完成日封存'};
 if(!verifiedScan)return bundle;
 // Use the actual complete official archive, not the Worker hash or a hybrid
 // of corrected and stale rows. Keep the original strategy engines unchanged.
 const verified=await root.ShitouLowBaseLifecycleV929.verifyArchive(market,date);
 if(verified.fingerprint!==market.contentSha256||verified.map.size!==rows.length)throw Error('官方市場指紋核驗未通過');
 const policy=root.ShitouScanPolicy5328,D=root.ShitouSelectionDataV2;
 if(!policy||!D)throw Error('選股共用驗證模組尚未載入');
 // Preserve the original scanner's two-market readiness gate. Derive
 // readiness from each official response, date and actual row count.
 const quoteSourcesReady={};
 for(const [key,marketCode,sourceKey,countKey,host] of [
  ['twse','TWSE','twseQuotes','twseRows','www.twse.com.tw'],
  ['tpex','TPEX','tpexQuotes','tpexRows','www.tpex.org.tw']
 ]){
  const evidence=market.sourceMeta?.[sourceKey],count=rows.filter(q=>String(q.market).toUpperCase()===marketCode).length;
  const url=new URL(evidence?.finalUrl||'https://invalid.example');
  quoteSourcesReady[key]=evidence?.status===200&&url.protocol==='https:'&&url.hostname===host&&String(evidence.finalDate||'').replaceAll('-','')===date.replaceAll('-','')&&count>0&&count===market.counts?.[countKey]&&rows.filter(q=>String(q.market).toUpperCase()===marketCode).every(q=>String(q.quoteDate||'').replaceAll('-','')===date.replaceAll('-',''));
 }
 if(!quoteSourcesReady.twse||!quoteSourcesReady.tpex)throw Error('官方上市或上櫃行情來源尚未核驗');
 const enriched=policy.applyStatus(bundle,market.exclusionStatus);
 const coverage=rows.filter(q=>q.industryCode&&q.industryName).length;
 const next={...enriched,source:'已核驗官方完成日封存｜前三套共用行情',snapshotDropped:0,meta:{...enriched.meta,source:'VERIFIED_OFFICIAL_ARCHIVE',quoteSourcesReady,twseQuotes:market.counts.twseRows,tpexQuotes:market.counts.tpexRows,industryCoverageRate:coverage/rows.length,tpexQuoteSource:market.sourceMeta.tpexQuotes.source,tpexCompanySource:market.sourceMeta.tpexCompanies.finalUrl,missingMarkets:[]}};
 // Bind the history manifest identity to the market snapshot for result caching.
 next.meta.historyManifestFingerprint=await root.ShitouOfficialResearchHistory.digest(manifestText);
 const check=D.inspectSnapshot?.(next);
 if(check&&check.ok!==true)throw Error('官方快照不符合原選股資料合約');
 return bind?D.bind(next):next;
}
// The first/second/third strategies share these original entrypoints.
 // Never relabel a fallback Worker snapshot as an archive. If the official
 // completed-day archive cannot be verified, the original guarded manual scan
 // stays available, while the official ranking audit still requires its hash.
 function installOfficialScannerSource(){
  for(const name of ['loadMomentumMarketBundleV377737','loadDayTradeMarketBundleV377736']){
   const original=root[name];if(typeof original!=='function'||original.__officialV932)return;
   const wrapped=async function(...args){
    try{return await loadBundle({verifiedScan:true});}
    catch(e){console.warn('官方封存尚未通過核驗，保留原Worker行情來源',e?.message||e);return original.apply(this,args);}
   };
   wrapped.__officialV932=true;root[name]=wrapped;
  }
 }
 // The legacy scanners own ranking, enrichment and report state. This
 // wrapper only persists completed, validated results, never intermediate rows.
 let primaryCacheBusy=false,liveDayTradeCheckpoint=null;
 const primaryDefs=[
  {strategy:1,run:'runMomentumScanV3769',button:'momentumScanButton',limit:'momentumDeepLimit',result:'momentumResult',message:'momentumImageMessage',rule:'MAIN-V9.31-cache1',
   get:()=>lastMomentumScanDataV3762,restore:scan=>{lastMomentumScanDataV3762=scan;renderMomentumScanResultV3765(scan);},
   running:()=>momentumScanRunningV3762,aborted:()=>momentumScanAbortV3762,
   pool:b=>buildMomentumPoolV377737(b,momentumDeepLimitV377737())},
  {strategy:2,run:'runDayTradeScanV1',button:'dayTradeScanButton',limit:'dayTradeDeepLimit',result:'dayTradeResult',message:'dayTradeImageMessage',rule:'DAYTRADE-R43-V9.31-cache1',
   get:()=>lastDayTradeScanDataV1,restore:scan=>{lastDayTradeScanDataV1=scan;renderDayTradeScanResultV1(scan);},
   running:()=>dayTradeScanRunningV1,aborted:()=>dayTradeScanAbortV1,
   pool:b=>buildDayTradePhase1PoolV1(b,dayTradeDeepLimitV377736())}
 ];
 async function primaryContext(def){
  try{
   if(!root.indexedDB||!root.crypto?.subtle)return null;
   const b=await loadBundle({verifiedScan:true,bind:false,signal:AbortSignal.timeout(15000)});
   const date=b.meta.completedTradeDate,hash=b.meta.snapshotContentSha256,history=b.meta.historyManifestFingerprint;
   if(![hash,history].every(x=>/^[a-f0-9]{64}$/.test(x||'')))return null;
   const mod=await import(new URL('strategy-scan-cache-v932.mjs?v=V932-1',d.baseURI).href);
   const scope=d.getElementById(def.limit)?.value||'all';
   const pool=def.pool(b);
   return {cache:mod.createIndexedStrategyScanCache(root.indexedDB),meta:{date,strategy:def.strategy,ruleVersion:def.rule,scope,snapshotVersion:hash+':'+history,params:{}},bundle:b,pool};
  }catch(_){return null;}
 }
 function validPrimary(scan,ctx,def){
  const m=scan?.marketBundleMeta;
  if(!scan||scan.completed!==true||scan.qualityPass!==true||scan.countsBalanced!==true||scan.pending!==0||scan.retryPending!==0||scan.failed!==0||scan.dataSkippedCount!==0||scan.snapshotDropped!==0||m?.source!=='VERIFIED_OFFICIAL_ARCHIVE'||m.snapshotContentSha256!==ctx.bundle.meta.snapshotContentSha256||m.historyManifestFingerprint!==ctx.bundle.meta.historyManifestFingerprint||!Array.isArray(scan.auditRows)||!Array.isArray(scan.candidates)||!Number.isSafeInteger(scan.total)||scan.done!==scan.total||scan.auditRows.length!==scan.total)return false;
  const date=ctx.meta.date.replaceAll('-',''),allCodes=new Set(ctx.bundle.map.keys()),seen=new Set();
  if(!scan.auditRows.every(row=>typeof row?.code==='string'&&allCodes.has(row.code)&&!seen.has(row.code)&&!['DATA','FAILED','RETRY'].includes(row.status)&&(seen.add(row.code),true)))return false;
  if(def.strategy===2&&(scan.fullDataReady!==true||scan.marketSnapshotFallbackCount!==0||scan.resourcePaused))return false;
  if(ctx.meta.scope==='all'&&scan.deferredCount!==0)return false;
  // Daytrade's second round may extend the first-round pool. Every audited
  // row must still be in the same verified full-market snapshot.
  if(def.strategy===1&&(scan.total!==ctx.pool.deep.length||scan.deferredCount!==ctx.pool.deferred.length||ctx.pool.deep.some(x=>!seen.has(x.code))))return false;
  const candidates=new Set();
  return scan.candidates.every(c=>{const code=String(c?.code||c?.report?.stock||c?.report?.code||''),day=String(c?.date||c?.report?.closeDate||'').replaceAll('-','');return seen.has(code)&&!candidates.has(code)&&day===date&&c.report&&(candidates.add(code),true);});
 }
 function installPrimaryCache(){
  for(const def of primaryDefs){
   const original=root[def.run],button=d.getElementById(def.button);
   if(typeof original!=='function'||!button||original.__primaryCacheV932)continue;
   const refresh=d.createElement('button');refresh.type='button';refresh.className='mini-btn';refresh.id=def.button+'Refresh';refresh.textContent='強制重掃';button.after(refresh);
   const wrapped=async function(force=false){
    if(primaryCacheBusy||primaryDefs.some(x=>x.running())||d.getElementById('strongStockScanButton')?.disabled||d.getElementById('mainForceLifelineRun')?.disabled||d.getElementById('lowBaseRun')?.disabled||d.getElementById('macdPlusScanButton')?.disabled)return;
    primaryCacheBusy=true;refresh.disabled=true;
    const controls=primaryDefs.flatMap(x=>[d.getElementById(x.button),d.getElementById(x.limit)]).filter(Boolean);
    const disabled=controls.map(x=>x.disabled);
    let locked=true;const unlock=()=>{if(locked){locked=false;controls.forEach((x,i)=>x.disabled=disabled[i]);}};
    controls.forEach(x=>x.disabled=true);
    try{
     const ctx=await primaryContext(def);
     const hit=ctx&&!force?await ctx.cache.read(ctx.meta):null;
     if(hit&&validPrimary(hit.result,ctx,def)){
      root.ShitouSelectionDataV2.bind(ctx.bundle);
      def.restore(hit.result);
      const target=d.getElementById(def.result),message=d.getElementById(def.message);
      if(target)target.style.display='block';
      if(message)message.textContent='已讀取 '+ctx.meta.date+' 同日快取｜盤後核驗結果';
      return hit.result;
     }
     const checkpointMeta=def.strategy===2&&ctx?{...ctx.meta,scope:'core-checkpoint:'+ctx.meta.scope}:null;
     if(force&&checkpointMeta)await ctx.cache.remove(checkpointMeta);
     const checkpoint=checkpointMeta?{
      snapshotVersion:ctx.meta.snapshotVersion,
      read:async()=>force?null:(await ctx.cache.read(checkpointMeta))?.result,
      write:async result=>ctx.cache.write(checkpointMeta,{verified:true,status:'partial-finalized',result:JSON.parse(JSON.stringify(result))})
     }:null;
     unlock();
     liveDayTradeCheckpoint=checkpoint;
     try{await original.call(root);}finally{liveDayTradeCheckpoint=null;}
     const scan=def.get();
     if(ctx&&!def.aborted()&&validPrimary(scan,ctx,def)){
      const current=await primaryContext(def);
      if(current&&current.meta.snapshotVersion===ctx.meta.snapshotVersion&&current.meta.scope===ctx.meta.scope&&!def.aborted()){
       const stored=await ctx.cache.write(ctx.meta,{verified:true,status:scan.deferredCount===0?'complete':'partial-finalized',result:JSON.parse(JSON.stringify(scan))});
       if(stored&&checkpointMeta)await ctx.cache.remove(checkpointMeta);
      }
     }
     return scan;
    }finally{unlock();primaryCacheBusy=false;refresh.disabled=false;}
   };
   wrapped.__primaryCacheV932=true;root[def.run]=()=>wrapped(false);root[def.run].__primaryCacheV932=true;refresh.onclick=()=>wrapped(true);
  }
 }
 function installOfficialRanks(){
  const entries=['momentumScanButton','dayTradeScanButton','strongStockScanButton'];
  for(const [i,id] of entries.entries()){
   const action=d.getElementById(id)?.parentElement;
   if(!action)continue;
   const strategy=i+1,details=d.createElement('details'),toggle=d.createElement('summary'),body=d.createElement('div');
   details.className='help-fold';details.id='officialStrategyRank'+strategy;
   toggle.textContent='盤後正式榜單';body.className='ui-help-content';body.setAttribute('aria-live','polite');
   details.append(toggle,body);action.after(details);
   let request=0;
   details.addEventListener('toggle',async()=>{
    const generation=++request;
    if(!details.open)return;
    body.textContent='核對最近完成交易日與榜單…';
    try{
     const signal=AbortSignal.timeout(12000);
     const bundle=await loadBundle({verifiedScan:true,bind:false,signal});
     const date=bundle.meta.completedTradeDate;
     const [r,mod]=await Promise.all([
      fetch(new URL('data/web-strategy-ranks/'+date+'/strategy-'+strategy+'.json',d.baseURI),{cache:'no-store',signal}),
      import(new URL('web-strategy-rank-archive-v932.mjs?v='+root.ShitouReleaseV50.displayCode,d.baseURI).href)
     ]);
     const rank=r.ok?await r.json():null;
     const valid=mod.validateWebStrategyRank(rank,{strategy,date,universe:bundle.snapshotRows,snapshotHash:bundle.meta.snapshotContentSha256,historyManifestHash:bundle.meta.historyManifestFingerprint,version:root.ShitouReleaseV50.displayCode});
     if(generation!==request)return;
     if(!valid){body.textContent=date+' 盤後正式榜單尚未核驗。';return;}
     const status=d.createElement('p');
     status.textContent=date+'｜正式候選 '+rank.formal+' 檔｜資料不足 '+rank.unavailable+' 檔｜'+(rank.complete?'完整市場核驗':'部分市場核驗');
     body.replaceChildren(status);
     if(!rank.formal){const empty=d.createElement('p');empty.textContent=rank.complete?'本日無符合條件股票。':'已核對範圍無候選。';body.append(empty);}
     for(const [label,rows] of [['正式候選',rank.rows],['觀察名單',rank.observations]]){
      if(!rows.length)continue;
      const heading=d.createElement('p'),list=d.createElement('ol');heading.textContent=label;
      for(const row of rows){const li=d.createElement('li');li.textContent=row.code+' '+row.name+'｜'+row.close.toLocaleString('zh-TW')+' 元';list.append(li);}
      body.append(heading,list);
     }
    }catch(_){if(generation===request)body.textContent='盤後正式榜單尚未核驗。';}
   });
  }
 }
 root.ShitouStrategyExtensionsV1=Object.freeze({loadBundle,getDayTradeCheckpoint:()=>liveDayTradeCheckpoint});
 function installStrategies(){installOfficialScannerSource();installPrimaryCache();installOfficialRanks();}
 if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',installStrategies,{once:true});else installStrategies();
// The same historical preview API is used by stock, index and K-line reports.
const shared=root.ShitouImageShareV1;
if(shared?.show&&shared?.close){
 root.showInfographicPreviewV3328=(canvas,name,title,options)=>shared.show(canvas,name,title,options);
 root.closeInfographicPreviewV3328=()=>{root.ShitouLifeViewer94?.reset();return shared.close();};
}
const loading=new Map(),cacheIdentity=root.ShitouReleaseV50.reportPreviewCacheVersion;
function dependency(name,file){
 if(root[name])return Promise.resolve(root[name]);
 if(loading.has(name))return loading.get(name);
 const pending=new Promise((resolve,reject)=>{
  const script=d.createElement('script');script.src=new URL('./'+file+'?v='+cacheIdentity,d.baseURI).href;
  script.onload=()=>root[name]?resolve(root[name]):reject(Error(file+' 模組未就緒'));
  script.onerror=()=>reject(Error(file+' 載入失敗'));d.head.append(script);
 }).catch(e=>{loading.delete(name);throw e;});
 loading.set(name,pending);return pending;
}
function style(file){if(![...d.querySelectorAll('link[rel=stylesheet]')].some(x=>new URL(x.href).pathname.endsWith('/'+file))){const link=d.createElement('link');link.rel='stylesheet';link.href=new URL('./'+file+'?v='+cacheIdentity,d.baseURI).href;d.head.append(link);}}
const by=id=>d.getElementById(id);
function stockSnapshot(){
 const s=root.ShitouResearchIntegration?.getCurrentStock?.(),raw=root.shitouGetLastReportV82?.();
 const code=String(raw?.stock||raw?.code||''),date=raw?.closeDate||raw?.marketDate||raw?.dataDate;
 if(!s?.analysis||!s.source||!code||s.analysis.code!==code||s.analysis.date!==date||s.analysis.validation?.technicalModelAvailable!==true)throw Error('請先完成個股盤後查詢及資料核對，不能使用前一檔或未完成行情。');
 const input=by('stockInput')?.value;
 if(!root.ShitouSimpleStockReport?.matchesCurrentStockInput(input,s.analysis))throw Error('輸入已變更，請先完成這檔股票的查詢。');
 return {code,date,analysis:s.analysis,source:s.source};
}
function sameStock(s){try{const current=stockSnapshot();return current.analysis===s.analysis&&current.source===s.source;}catch(_){return false;}}
async function openStock(kind,button,status){
 if(button.disabled)return;button.disabled=true;button.setAttribute('aria-busy','true');status.textContent='核對目前完成日 K，準備圖片…';
 try{
  const s=stockSnapshot();
  if(!shared?.show||!root.ShitouLifeViewer94)throw Error('共用圖片預覽尚未載入');
  await d.fonts?.ready;
  let pages;
  for(const [name,file] of [['ShitouLifeIntelligence913','life-line-intelligence-v913.js'],['ShitouTransparency916','life-risk-transparency-v916.js'],['ShitouHeikinAshi920','heikin-ashi-life-v920.js'],['ShitouLifeVisual913','life-line-visual-v913.js']])await dependency(name,file);
  const report=root.ShitouKlineLife03Report,study=report.inspect(s.analysis);
  const display={fields:report.fields(study),teaching:report.teaching()};
  await root.ShitouLifeVisual913.ready(d);
  pages=root.ShitouLifeVisual913.build(study,{document:d,v916:true,source:s.source,display});
  const magicIndex=pages.findIndex(p=>p.dataset?.heikinAshiAudit);
  if(magicIndex<0)throw Error('完整報告缺少神奇K線頁');
  if(!sameStock(s))throw Error('查詢已變更，請重新產生圖片');
  if(!pages?.length)throw Error('圖片內容尚未備妥');
  shared.mount();
  const shown=await root.ShitouLifeViewer94.show(pages,kind==='magic'?magicIndex:0);
  if(!sameStock(s)){shared.close();throw Error('查詢已更新，請重新產生圖片');}
  if(!shown)throw Error('圖片預覽尚未完成');
  root.ShitouHeikinAshi920.installJump(d,pages);
  status.textContent=s.code+'｜'+s.date+'｜圖片已備妥，可下載或分享。';
 }catch(error){status.textContent=error.message||'圖片未完成';}
 finally{button.disabled=false;button.removeAttribute('aria-busy');}
}
function installReports(){
 style('market-life-v96.css');style('report-preview-v926.css');
 const host=by('stockReportActionsPanel');
 if(host&&!by('stockLifeReportButton')){
  const box=d.createElement('div');box.className='stock-image-generator-actions';
  const status=d.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.id='restoredStockImageStatus';
  for(const [id,title,kind] of [['stockLifeReportButton','生命線圖片報告','life'],['stockMagicKlineReportButton','神奇K線圖片報告','magic']]){
   const b=d.createElement('button');b.id=id;b.className='copy-btn image-btn';b.type='button';b.textContent=title;b.onclick=()=>openStock(kind,b,status);box.append(b);
  }
  box.append(status);(host.querySelector('.copy-actions')||host).append(box);
 }

}
if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',installReports,{once:true});else installReports();
})(globalThis);
