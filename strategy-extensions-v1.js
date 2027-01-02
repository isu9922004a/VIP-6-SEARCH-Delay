/* Mount independent strategy hosts before the new UI modules install. */
(function(root){'use strict';const d=root.document;if(!d||root.ShitouStrategyExtensionsV1)return;const main=d.querySelector('main.container');if(!main)return;
const panel=d.createElement('section');panel.id='mainForceLifelinePanel';panel.className='panel';main.append(panel);
async function loadBundle({verifiedScan=false,signal,bind=true}={}){
 const read=async path=>{const r=await fetch(new URL(path,d.baseURI),{cache:'no-store',signal});if(!r.ok)throw Error('資料未取得 '+path);return r;};
 const [market,manifestText,index]=await Promise.all([read('data/market/latest.json').then(r=>r.json()),read('data/research/manifest.json').then(r=>r.text()),read('data/index/TAIEX.json').then(r=>r.json())]);
 const manifest=JSON.parse(manifestText);
 const {scannerCalendar}=await import('./calendar-coverage.mjs');
 const clock=new Date();
 const date=root.ShitouMainForceLife97.latestSession(scannerCalendar(index.tradingCalendar,clock),clock);
 root.ShitouOfficialResearchHistory.inspectManifest(manifest,date);
 if(market.marketCoverageReady!==true||market.tradeDateIso!==date||manifest.snapshotContentSha256!==market.contentSha256||!Array.isArray(market.rows)||market.rows.length!==manifest.universe||new Set(market.rows.map(x=>x.code)).size!==market.rows.length||market.sourceMeta?.twseCompanies?.status!==200||market.sourceMeta?.tpexCompanies?.status!==200)throw Error('完成日、完整市場或官方來源尚未對齊');
 const rows=market.rows,map=new Map(rows.map(q=>[q.code,{...q,quoteDate:date,volumeUnit:'shares'}])),sectorMap=new Map(rows.map(q=>[q.code,{industryCode:q.industryCode,industryName:q.industryName,industry:q.industry}]));
 const meta={total:rows.length,targetTradeDate:date,completedTradeDate:date,expectedTradeDate:date,twseQuoteDate:date,tpexQuoteDate:date,marketCoverageReady:true,industryCoverageReady:rows.every(q=>!root.ShitouRestaurantCore.ordinary(q.code,q)||q.industryCode&&q.industryName),snapshotTimelinessReady:true,snapshotContentSha256:market.contentSha256,exclusionCoverageReady:market.exclusionStatus?.ready===true,exclusionDate:market.exclusionStatus?.date,marketCalendar:market.marketCalendar};
 const bundle={map,sectorMap,meta,snapshotRows:rows.length,marketSnapshot:market,exclusionStatus:market.exclusionStatus,source:'已核驗官方完成日封存'};
 await import(new URL('strategy-liquidity-browser-v957.js?v=V9.60-REVIEW1',d.baseURI).href);
 root.ShitouLiquidityV957.primary();
 bundle.liquidityV957=await root.ShitouLiquidityV957.ensure({market,date,manifestText,signal})||null;
 if(!verifiedScan)return bundle;
 // Use the actual complete official archive, not the Worker hash or a hybrid
 // of corrected and stale rows. Keep the original strategy engines unchanged.
 // The same current-session recovery verifier used by the verified daytrade archive.
 const {verifyCurrentArchive}=await import(new URL('verified-current-daytrade-market.mjs?v=V9.56-SOURCE1',d.baseURI).href);
 const verified=await verifyCurrentArchive(market,date,{readText:async path=>(await read(path)).text()});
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
  quoteSourcesReady[key]=evidence?.status===200&&url.protocol==='https:'&&(url.hostname===host||(key==='twse'&&url.hostname==='openapi.twse.com.tw'&&url.pathname==='/v1/exchangeReport/STOCK_DAY_ALL'))&&String(evidence.finalDate||'').replaceAll('-','')===date.replaceAll('-','')&&count>0&&count===market.counts?.[countKey]&&rows.filter(q=>String(q.market).toUpperCase()===marketCode).every(q=>String(q.quoteDate||'').replaceAll('-','')===date.replaceAll('-',''));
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
 // V9.57 formal candidates require the same-session admission artifact.
 // Do not fall back to an unverified Worker pool; individual research is separate.
 function installOfficialScannerSource(){
  for(const name of ['loadMomentumMarketBundleV377737','loadDayTradeMarketBundleV377736']){
   const original=root[name];if(typeof original!=='function'||original.__officialV932)return;
   const wrapped=async function(...args){
    const bundle=await loadBundle({verifiedScan:true});
    if(!bundle.liquidityV957)throw Error('同日流動性資料尚未核驗，不顯示正式候選');
    return bundle;
   };
   wrapped.__officialV932=true;root[name]=wrapped;
  }
 }
 // The legacy scanners own ranking, enrichment and report state. This
 // wrapper only persists completed, validated results, never intermediate rows.
 let primaryCacheBusy=false,liveDayTradeCheckpoint=null;
 const primaryDefs=[
  {strategy:1,run:'runMomentumScanV3769',button:'momentumScanButton',limit:'momentumDeepLimit',result:'momentumResult',message:'momentumImageMessage',rule:'MAIN-V9.57-liquidity-cache1',
   get:()=>lastMomentumScanDataV3762,restore:scan=>{lastMomentumScanDataV3762=scan;renderMomentumScanResultV3765(scan);},
   running:()=>momentumScanRunningV3762,aborted:()=>momentumScanAbortV3762,
   pool:b=>buildMomentumPoolV377737(b,momentumDeepLimitV377737())}
 ];
 async function primaryContext(def){
  try{
   if(!root.indexedDB||!root.crypto?.subtle)return null;
   const b=await loadBundle({verifiedScan:true,bind:false,signal:AbortSignal.timeout(15000)});
   if(!b.liquidityV957)return null;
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
  return scan.candidates.every(c=>{const code=String(c?.code||c?.report?.stock||c?.report?.code||''),day=String(c?.date||c?.report?.closeDate||'').replaceAll('-','');return ctx.bundle.liquidityV957?.records[code]?.swing.pass===true&&seen.has(code)&&!candidates.has(code)&&day===date&&c.report&&(candidates.add(code),true);});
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
 function archiveImagePages(rank,mod){
  const width=1284,height=2778,margin=76,font='40px "Noto Sans TC", sans-serif';
  const probe=d.createElement('canvas').getContext('2d');probe.font=font;
  const lines=[];
  for(const [label,rows] of [['正式候選',rank.rows],['觀察名單',rank.observations]]){
   if(!rows.length)continue;
   lines.push(label);
   rows.forEach((row,i)=>{
    let line='';
    for(const character of (i+1)+'. '+mod.webStrategyRowText(row,rank.strategy)){
     if(probe.measureText(line+character).width>width-2*margin){lines.push(line);line='';}
     line+=character;
    }
    if(line)lines.push(line);
   });
  }
  if(!rank.formal)lines.unshift(rank.complete?'本日無符合條件股票。':'已核對範圍無正式候選。');
  const pages=[];
  for(let offset=0;offset<lines.length;offset+=38){
   const rows=lines.slice(offset,offset+38),index=pages.length+1;
   const title=mod.webStrategyNames[rank.strategy]+'｜'+rank.date;
   const filename='石頭少爺_'+mod.webStrategyNames[rank.strategy]+'_'+rank.date+'_P'+String(index).padStart(2,'0')+'_正式榜單.png';
   const render=({top=0,height:region=height,scale=1}={})=>{
    const c=d.createElement('canvas');c.width=Math.round(width*scale);c.height=Math.round(region*scale);
    const ctx=c.getContext('2d');ctx.setTransform(scale,0,0,scale,0,-top*scale);
    ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.fillStyle='#132b4a';ctx.font='bold 57px "Noto Sans TC", sans-serif';
    ctx.fillText(mod.webStrategyNames[rank.strategy]+'｜盤後正式榜單',margin,116);
    ctx.font=font;ctx.fillText(rank.date+'｜'+(rank.complete?'完整市場核驗':'部分市場核驗'),margin,198);
    ctx.fillText('已查 '+rank.scanned+'／'+rank.planned+'｜正式 '+rank.formal+'｜資料不足 '+rank.unavailable,margin,258);
    rows.forEach((line,i)=>ctx.fillText(line,margin,361+i*58));
    ctx.fillText('石頭少爺 AGENT｜第 '+index+' 頁',margin,2660);
    return c;
   };
   pages.push({width,height,title,filename,reportLabel:'盤後正式榜單',dataset:{strategyRankAudit:true},renderExportRegion:render,toBlob(cb,type){
    const c=render();c.toBlob(blob=>{c.width=c.height=1;cb(blob);},type||'image/png');
   }});
  }
  return pages;
 }

 function installOfficialRanks(){
  const entries=['momentumScanButton','dayTradeScanButton','strongStockScanButton','mainForceLifelineRun','lowBaseRun','macdPlusScanButton'];
  for(const [i,id] of entries.entries()){
   if(d.getElementById('officialStrategyRank'+(i+1)))continue;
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
     const archivePath='data/web-strategy-ranks/'+date+'/';
     const [manifestResponse,mod]=await Promise.all([
      fetch(new URL(archivePath+'manifest.json',d.baseURI),{cache:'no-cache',signal}),
      import(new URL('web-strategy-rank-archive-v932.mjs',d.baseURI).href)
     ]);
     const identity={strategy,date,universe:bundle.snapshotRows,snapshotHash:bundle.meta.snapshotContentSha256,historyManifestHash:bundle.meta.historyManifestFingerprint,version:root.ShitouReleaseV50.webRankArchiveVersion??root.ShitouReleaseV50.displayCode};
     let raw,cacheHit=false,websiteRank;
     let sourceRank;
     if(strategy===2){
      const {loadNextDayRank}=await import('./nextday-daytrade-rank-v932.mjs');
      sourceRank=await loadNextDayRank(date,async path=>{
       const response=await fetch(new URL(path,d.baseURI),{cache:'no-store',signal});
       if(!response.ok)throw Error('隔日當沖封存無法讀取');
       return response.text();
      });
      if(sourceRank.snapshotHash!==identity.snapshotHash)throw Error('行情指紋不符');
      sourceRank={...sourceRank,strategy,strategyName:mod.webStrategyNames[strategy]};
     }
     if(!sourceRank && manifestResponse.ok){
      const manifest=await manifestResponse.json();
      const acceptedVersion=mod.archiveVersionForUi(identity.version,manifest.version);
      if(!acceptedVersion)throw Error('榜單版本尚未核驗');
      identity.version=acceptedVersion;
      const receipt=mod.webStrategyArchiveDigest(manifest,identity);
      if(!receipt)throw Error('榜單指紋未核驗');
      const verified=await mod.readVerifiedWebRank({
       identity,receipt,digest:root.ShitouOfficialResearchHistory.digest,
       readRaw:async()=>{
        const response=await fetch(new URL(archivePath+'strategy-'+strategy+'.json',d.baseURI),{cache:'no-store',signal});
        return response.ok?response.text():null;
       }
      });
      websiteRank=verified.rank;cacheHit=verified.cacheHit;
     }else if(!sourceRank && manifestResponse.status!==404)throw Error('無法核對榜單指紋');
     if(!sourceRank&&!websiteRank&&strategy<=3){
      const response=await fetch(new URL(archivePath+'strategy-'+strategy+'.json',d.baseURI),{cache:'no-store',signal});
      if(response.ok)raw=await response.text();
     }
     let rank=sourceRank||websiteRank||(raw?JSON.parse(raw):null);
     const valid=Boolean(sourceRank||websiteRank)||Boolean(strategy<=3&&rank?.ruleVersion===undefined&&mod.validateWebStrategyRank(rank,identity));
     if(generation!==request)return;
     if(!valid){body.textContent=date+' 盤後正式榜單尚未核驗。';return;}
     const {verifyLiquidityArtifact,filterRankLiquidity}=await import('./strategy-liquidity-v957.mjs');
     const response=await fetch(new URL('data/strategy-liquidity/latest.json',d.baseURI),{cache:'no-store',signal});
     const liq=response.ok?await verifyLiquidityArtifact(await response.json(),{market:bundle.marketSnapshot,date,historyManifestHash:identity.historyManifestHash}):null;
     rank=filterRankLiquidity(rank,liq,{daytrade:strategy===2,strategy});
     if(!rank){body.textContent=date+' 同日流動性篩選資料尚未核驗，不顯示正式候選。';return;}
     const status=d.createElement('p');
     const headline=date+'｜已查 '+rank.scanned+'／'+rank.planned+'｜正式候選 '+rank.formal+' 檔｜資料不足 '+rank.unavailable+' 檔｜'+(rank.complete?'完整市場核驗':'部分市場核驗');
     status.textContent=headline+'｜流動性排除 '+rank.liquidityV957.excluded+' 檔｜等待確認 '+rank.breakoutReviewV958.waiting+' 檔｜風險待核 '+rank.breakoutReviewV958.pending+' 檔'+(cacheHit?'｜已核對同日快取':'');
     body.replaceChildren(status);
     if(rank.generatedAt){const time=d.createElement('p');time.textContent='榜單更新 '+new Date(rank.generatedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'});body.append(time);}
     const picture=d.createElement('button');picture.type='button';picture.className='mini-btn';picture.textContent='榜單圖片與分享';
     picture.onclick=async()=>{
      picture.disabled=true;
      try{await d.fonts.ready;await root.ShitouLifeViewer94.show(archiveImagePages(rank,mod));}
      catch(_){status.textContent=headline+'｜圖片暫時無法產生';}
      finally{picture.disabled=false;}
     };
     body.append(picture);
     if(!rank.formal){const empty=d.createElement('p');empty.textContent=rank.complete?'本日無符合條件股票。':'已核對範圍無候選。';body.append(empty);}
     for(const [label,rows] of [['正式候選',rank.rows],['觀察名單',rank.observations]]){
      if(!rows.length)continue;
      const heading=d.createElement('p'),list=d.createElement('ol');heading.textContent=label;
      for(const row of rows){const li=d.createElement('li');li.textContent=mod.webStrategyRowText(row,strategy)+(row.breakoutReviewV958?'｜'+row.breakoutReviewV958.reasons.join('；'):'');list.append(li);}
      body.append(heading,list);
     }
    }catch(_){if(generation===request)body.textContent='盤後正式榜單尚未核驗。';}
   });
  }
 }
 root.ShitouStrategyExtensionsV1=Object.freeze({loadBundle,getDayTradeCheckpoint:()=>liveDayTradeCheckpoint});
 function installStrategies(){installOfficialScannerSource();installPrimaryCache();installOfficialRanks();}

 root.addEventListener?.('load',installOfficialRanks,{once:true});
// The same historical preview API is used by stock, index and K-line reports.
const shared=root.ShitouImageShareV1;
if(shared?.show&&shared?.close){
 root.showInfographicPreviewV3328=(canvas,name,title,options)=>shared.show(canvas,name,title,options);
 root.closeInfographicPreviewV3328=()=>{root.ShitouLifeViewer94?.reset();return shared.close();};
}
const loading=new Map(),cacheIdentity=root.ShitouReleaseV50.reportPreviewCacheVersion;
const tech936=root.ShitouReleaseV50?.displayCode&&['V9.36','V9.37','V9.38','V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(root.ShitouReleaseV50.displayCode);
function dependency(name,file){
 if(root[name])return Promise.resolve(root[name]);
 if(loading.has(name))return loading.get(name);
 const pending=new Promise((resolve,reject)=>{
  const script=d.createElement('script');script.src=new URL('./'+file+'?v='+(tech936&&(/lifeline-.*v936|life-line-visual-v913/.test(file))?root.ShitouReleaseV50.displayCode+'-LIFE-SIGNAL1':cacheIdentity),d.baseURI).href;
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
  if(kind==='context'){
   const history=root.ShitouOfficialResearchHistory;
   const raw=history?.get(s.code,s.date)??await history?.load(s.code,{date:s.date,market:s.source.market}).catch(()=>null);
   const [{postcloseContext},{makeContextPage}]=await Promise.all([import('./postclose-context-v955.mjs'),import('./postclose-context-page-v955.mjs')]);
   if(!sameStock(s))throw Error('查詢已變更，請重新產生圖片');
   const valid=raw?.stock===s.code&&raw.closeDate===s.date&&history.proof(raw);
   const context=valid?postcloseContext(raw,{rangeResearch:root.ShitouStructureContext?.confirmationResearch?.(raw)}):
    {state:'DATA_INSUFFICIENT',date:s.date,lines:['同日正式研究行情未核對，暫不列走勢品質及關卡。']};
   const page=makeContextPage(context,{document:d,code:s.code,name:s.analysis.name,date:s.date});
   if(!page||!shared?.show||!root.ShitouLifeViewer94)throw Error('共用圖片預覽尚未載入');
   await d.fonts?.ready;if(!sameStock(s))throw Error('查詢已變更，請重新產生圖片');
   shared.mount();const shown=await root.ShitouLifeViewer94.show([page]);
   if(!sameStock(s)){shared.close();throw Error('查詢已更新，請重新產生圖片');}
   if(!shown)throw Error('圖片預覽尚未完成');
   status.textContent=s.code+'｜'+s.date+'｜輔助觀察圖片已備妥。';return;
  }
  const days=s.analysis.validation?.historyBarCount;
  if(Number.isSafeInteger(days)&&days>=0&&days<4){
   shared?.close?.();
   throw Error(s.code+'｜目前只有 '+days+' 天連續收盤資料，畫生命線圖至少需要 4 天，還差 '+(4-days)+' 天。這次不出圖。');
  }
  if(!shared?.show||!root.ShitouLifeViewer94)throw Error('共用圖片預覽尚未載入');
  await d.fonts?.ready;
  let pages;
  for(const [name,file] of [['ShitouLifeIntelligence913','life-line-intelligence-v913.js'],['ShitouTransparency916','life-risk-transparency-v916.js'],['ShitouHeikinAshi920','heikin-ashi-life-v920.js'],['ShitouLifeVisual913','life-line-visual-v913.js']])await dependency(name,file);
  const report=root.ShitouKlineLife03Report;
  const analysis=s.source.financialOfficialDailyOnly===true?root.ShitouKlineLife03.withSource(s.analysis,s.source):s.analysis;
  if(analysis.sourceBindingError===true)throw Error('金融股圖片報告的日K來源與分析結果不一致，請重新查詢。');
  const study=report.inspect(analysis);
  const display={fields:report.fields(study),teaching:report.teaching()};
  await root.ShitouLifeVisual913.ready(d);
  let technical=null;
  if(tech936&&kind==='life'){
   for(const [name,file] of [['ShitouLifelineStructure936','lifeline-structure-v936.js'],['ShitouLifelineStructureSource936','lifeline-structure-source-v936.js'],['ShitouLifelineStructureDraw936','lifeline-structure-draw-v936.js'],['ShitouLifelineStructureReport936','lifeline-structure-report-v936.js'],['ShitouLifelineLabelSettings936','lifeline-label-settings-v936.js']])await dependency(name,file);
   const pref=root.ShitouLifelineLabelSettings936,state=pref.load();
   const result=root.ShitouLifelineStructureSource936.fromVerifiedRecord(s.source,{kind:'stock',study});
   if(result){
    const bound=root.ShitouKlineLife03.withSource(analysis,s.source);
    const history=root.ShitouOfficialResearchHistory,archive=history?.get(s.code,s.date);
    const volume=bound.sourceBindingError?null:root.ShitouLifelineStructureSource936.stockReportVolumeFromSnapshot(s.source,
      {...study,sourceVolumeAudit:bound.sourceVolumeAudit??study.sourceVolumeAudit},study.validatedBars,archive,archive?history.proof(archive):null);
    technical={result,flags:pref.resolve(state),mode:state.mode,volume};
   }
  }
  // The new label is optional and bound to the exact same completed chart.
  // No historical trade labels are inferred from today's archive or risk list.
  let lifeLineHint=null;
  if(kind==='life'){
   try{
    const history=root.ShitouOfficialResearchHistory;
    const raw=history?.get(s.code,s.date)??await history?.load(s.code,{date:s.date,market:s.source.market});
    const proof=history?.proof(raw);
    const life=root.ShitouLifeVisual972.model(study,{source:s.source});
    const [{verifiedPriceRelease},{latestRiskSession},{loadLifeLineSignal}]=await Promise.all([
     import('./price-window.mjs'),import('./market-risk-snapshot-v934.mjs'),import('./stock-lifeline-signal-v1.mjs')]);
    const readText=async path=>{
     const res=await root.fetch(new URL(path,d.baseURI),{cache:'no-store',signal:AbortSignal.timeout(6000)});
     if(!res.ok)throw Error('COVERAGE');return res.text();
    };
    const [cal,index]=await Promise.all(['data/market/research-calendar.json','data/index/TAIEX.json'].map(async path=>JSON.parse(await readText(path))));
    if(proof&&raw?.stock===s.code&&raw.closeDate===s.date&&raw.market===s.source.market&&
      index.symbol==='TAIEX'&&index.completed===true&&index.closeDate===s.date&&index.tradingCalendar?.verified===true&&
      latestRiskSession(index.tradingCalendar)===s.date&&cal.verified===true&&cal.sourceSnapshotDate===s.date&&
      cal.dates.at(-1)===s.date&&/^[a-f0-9]{64}$/.test(cal.sourceSnapshotHash)){
     const release=await verifiedPriceRelease(readText,{date:s.date,snapshotHash:cal.sourceSnapshotHash});
     lifeLineHint=await loadLifeLineSignal(readText,{raw,proof,release,life,snapshotHash:cal.sourceSnapshotHash});
    }
   }catch{/* Optional annotation must never block the existing image report. */}
  }
  if(!sameStock(s))throw Error('查詢已變更，請重新產生圖片');
  pages=root.ShitouLifeVisual913.build(study,{document:d,v916:true,source:s.source,display,technical,lifeLineHint});
  if(technical){
   const z=root.ShitouLifelineStructureReport936.page(technical.result,{name:study.name||s.analysis.name||s.code,code:s.code,unit:'元',document:d});
   if(z)pages.push(z);
  }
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
  for(const [id,title,kind] of [['stockLifeReportButton','生命線圖片報告','life'],['stockMagicKlineReportButton','神奇K線圖片報告','magic'],...(['V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(root.ShitouReleaseV50?.displayCode)?[['stockContextReportButton','SNR 走勢品質圖片','context']]:[])]){
   const b=d.createElement('button');b.id=id;b.className='copy-btn image-btn';b.type='button';b.textContent=title;b.onclick=()=>openStock(kind,b,status);box.append(b);
  }
  if(tech936){
   const b=d.createElement('button'),panel=d.createElement('div');b.id='stockTechnicalLabels936';panel.id='stockTechnicalPanel936';
   b.type='button';b.className='copy-btn image-btn';b.textContent='技術標籤設定';panel.hidden=true;b.disabled=true;box.append(b,panel);
   dependency('ShitouLifelineLabelSettings936','lifeline-label-settings-v936.js').then(api=>{
    api.attach({button:b,panel,onChange:()=>{status.textContent='設定已儲存；重新產生圖片即可更新。';}});
    b.disabled=false;
   }).catch(()=>{b.hidden=true;});
  }
  box.append(status);(host.querySelector('.copy-actions')||host).append(box);
 }
 // Restore the existing independent Kronos stock report entry, without altering
 // the normal stock analysis or the four-page life-line viewer.
 if(host&&root.ShitouSimpleStockReport?.init&&!by('stockSimpleAnalysisButton')&&!by('stockSimpleAnalysisWatermarkButton')){
  const box=d.createElement('div');box.className='stock-image-generator-actions';
  for(const [id,title] of [['stockSimpleAnalysisButton','個股精簡研究（Kronos）'],['stockSimpleAnalysisWatermarkButton','個股精簡研究（Kronos）浮水印版']]){
   const button=d.createElement('button');button.id=id;button.className='copy-btn image-btn';button.type='button';button.textContent=title;box.append(button);
  }
  (host.querySelector('.copy-actions')||host).append(box);root.ShitouSimpleStockReport.init();
 }
 if(host&&root.ShitouResearchIntegration?.exportData&&!by('stockMultiResearchCsv')){
  const box=d.createElement('div');box.className='stock-image-generator-actions';
  const status=d.createElement('p');status.id='stockMultiResearchStatus';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  for(const [id,label,kind] of [['stockMultiResearchCsv','匯出繁體中文研究表（CSV）','csv-zh'],['stockMultiResearchTxt','匯出文字報告（TXT）','txt'],['stockMultiResearchDrax','DRAX 價格對應提醒','drax']]){
   const button=d.createElement('button');button.id=id;button.type='button';button.className='copy-btn';button.textContent=label;
   button.addEventListener('click',()=>{
    try{
     const s=stockSnapshot();
     if(s.source.etfResearchOnly===true)throw Error('ETF 僅開放已核驗的專屬圖片研究。');
     if(by('searchButton')?.disabled)throw Error('查詢尚未完成，請重新核對。');
     if(kind==='drax'){
      if(!root.ShitouDraxPriceReminder?.open)throw Error('價格提醒模組尚未載入。');
      root.ShitouDraxPriceReminder.open(s.analysis,button);return;
     }
     const output=root.ShitouResearchIntegration.exportData(kind);
     if(!output)throw Error('目前沒有可匯出的研究資料。');
     status.textContent=s.code+'｜'+s.date+'｜已交付研究檔案下載。';
    }catch(error){status.textContent=String(error.message||error);}
   });box.append(button);
  }
  box.append(status);(host.querySelector('.copy-actions')||host).append(box);
 }

}
function install(){
 installStrategies();installReports();
 const v=root.ShitouReleaseV50?.displayCode;
 if(v==='V9.66'&&by('market-observations'))import(new URL('./market-rebound-entry-v966.mjs?v=V9.66-REBOUND2',d.baseURI).href).catch(error=>console.warn('真假反彈判讀暫未載入',error?.message));
 if(['V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))import(new URL('./custom-screener-ui.mjs?v=V9.64-COURSE1',d.baseURI).href).then(m=>m.mountCustomScreener(d)).catch(error=>console.warn('自訂盤後濾網暫未載入',error?.message));
 if(['V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))import(new URL('./etf-holdings-nav-v941.mjs',d.baseURI).href).then(m=>m.mountEtfHoldingsNav(d)).catch(error=>console.warn('ETF 入口暫未載入',error?.message));
 if(['V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))import(new URL('./market-reports-v942.mjs?v=V9.42',d.baseURI).href).catch(error=>console.warn('大盤圖片入口暫未載入',error?.message));
 if(['V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))import(new URL('./ai-screen-nav-v942.mjs',d.baseURI).href).then(m=>m.mountAiScreenNav(d)).catch(error=>console.warn('AI 篩選入口暫未載入',error?.message));
 if(['V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v))import(new URL('./stock-workspace-v939.mjs?v=V9.66-REBOUND1',d.baseURI).href).catch(error=>console.warn('個股盤後介面暫未載入',error?.message));
 if(['V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v)){
  import(new URL('./stock-jump-v940.mjs?v=V9.43-RANKSHARE1',d.baseURI).href).then(m=>m.installStockJump(d,root)).catch(error=>console.warn('個股跳轉暫未載入',error?.message));
  import(new URL('./stock-selection-funnel-v940.mjs',d.baseURI).href).then(m=>m.installSelectionFunnel(root)).catch(error=>console.warn('選股統計暫未載入',error?.message));
  import(new URL('./nextday-short-v940-ui.mjs?v=V9.60-COURSE1',d.baseURI).href).then(m=>m.mountNextDayShort(d,root)).catch(error=>console.warn('盤後當沖空暫未載入',error?.message));
  const render=root.renderMomentumScanResultV3765;
  if(typeof render==='function')root.renderMomentumScanResultV3765=function(scan){
   const result=render.apply(this,arguments),host=by('momentumResult');
   root.ShitouSelectionFunnelV940?.native(1,host,scan);
   root.ShitouStockJumpV940?.decorate(1,host,scan);
   return result;
  };
 }
 import(new URL('./postclose-dashboard-v933.mjs?v='+(['V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(v)?v+'-LIQUIDITY1':['V9.55','V9.56'].includes(v)?'V9.55-CONTEXT1':v==='V9.54'?'V9.54-OBS1':v==='V9.53'?'V9.53-FUND1':['V9.49','V9.50','V9.51'].includes(v)?'V9.51-MOBILE2':v==='V9.45'?'V9.45-STRATEGY1':v==='V9.43'?'V9.43-RANKSHARE1':v==='V9.42'?'V9.42-AISCREEN1':v==='V9.41'?'V9.41-ETF1':v==='V9.40'?'V9.40-SELECTION1':v==='V9.39'?'V9.39-STOCK1':'V9.38-RISK1'),d.baseURI).href).catch(error=>console.warn('盤後摘要暫未載入',error?.message));
}
if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',install,{once:true});else install();
})(globalThis);
