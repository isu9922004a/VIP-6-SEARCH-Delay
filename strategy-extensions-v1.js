/* Mount independent strategy hosts before the new UI modules install. */
(function(root){'use strict';const d=root.document;if(!d||root.ShitouStrategyExtensionsV1)return;const main=d.querySelector('main.container');if(!main)return;
const panel=d.createElement('section');panel.id='mainForceLifelinePanel';panel.className='panel';main.append(panel);
async function loadBundle({verifiedScan=false}={}){
 const json=async path=>{const r=await fetch(new URL(path,d.baseURI),{cache:'no-store'});if(!r.ok)throw Error('資料未取得 '+path);return r.json();};
 const [market,manifest,index]=await Promise.all([json('data/market/latest.json'),json('data/research/manifest.json'),json('data/index/TAIEX.json')]);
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
 const check=D.inspectSnapshot?.(next);
 if(check&&check.ok!==true)throw Error('官方快照不符合原選股資料合約');
 return D.bind(next);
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
 root.ShitouStrategyExtensionsV1=Object.freeze({loadBundle});
 if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',installOfficialScannerSource,{once:true});else installOfficialScannerSource();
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
