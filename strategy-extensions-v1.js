/* Mount independent strategy hosts before the new UI modules install. */
(function(root){'use strict';const d=root.document;if(!d)return;const main=d.querySelector('main.container');if(!main)return;
const panel=d.createElement('section');panel.id='mainForceLifelinePanel';panel.className='panel';main.append(panel);
async function loadBundle(){
 const json=async path=>{const r=await fetch(new URL(path,d.baseURI),{cache:'no-store'});if(!r.ok)throw Error('資料未取得 '+path);return r.json();};
 const [market,manifest,index]=await Promise.all([json('data/market/latest.json'),json('data/research/manifest.json'),json('data/index/TAIEX.json')]);
 const date=root.ShitouMainForceLife97.latestSession(index.tradingCalendar,new Date());
 root.ShitouOfficialResearchHistory.inspectManifest(manifest,date);
 if(market.marketCoverageReady!==true||market.tradeDateIso!==date||manifest.snapshotContentSha256!==market.contentSha256||!Array.isArray(market.rows)||market.rows.length!==manifest.universe||new Set(market.rows.map(x=>x.code)).size!==market.rows.length||market.sourceMeta?.twseCompanies?.status!==200||market.sourceMeta?.tpexCompanies?.status!==200)throw Error('完成日、完整市場或官方來源尚未對齊');
 const rows=market.rows,map=new Map(rows.map(q=>[q.code,{...q,quoteDate:date,volumeUnit:'shares'}])),sectorMap=new Map(rows.map(q=>[q.code,{industryCode:q.industryCode,industryName:q.industryName,industry:q.industry}]));
 const meta={total:rows.length,targetTradeDate:date,completedTradeDate:date,expectedTradeDate:date,twseQuoteDate:date,tpexQuoteDate:date,marketCoverageReady:true,industryCoverageReady:rows.every(q=>!root.ShitouRestaurantCore.ordinary(q.code,q)||q.industryCode&&q.industryName),snapshotTimelinessReady:true,snapshotContentSha256:market.contentSha256,exclusionCoverageReady:market.exclusionStatus?.ready===true,exclusionDate:market.exclusionStatus?.date,marketCalendar:market.marketCalendar};
 return {map,sectorMap,meta,snapshotRows:rows.length,exclusionStatus:market.exclusionStatus,source:'已核驗官方完成日封存'};
}
root.ShitouStrategyExtensionsV1=Object.freeze({loadBundle});
// The same historical preview API is used by stock, index and K-line reports.
const shared=root.ShitouImageShareV1;
if(shared?.show&&shared?.close){
 root.showInfographicPreviewV3328=(canvas,name,title,options)=>shared.show(canvas,name,title,options);
 root.closeInfographicPreviewV3328=()=>{root.ShitouLifeViewer94?.reset();return shared.close();};
}
const loading=new Map();
function dependency(name,file){
 if(root[name])return Promise.resolve(root[name]);
 if(loading.has(name))return loading.get(name);
 const pending=new Promise((resolve,reject)=>{
  const script=d.createElement('script');script.src=new URL('./'+file+'?v=V9.30-REPORTRESTORE1',d.baseURI).href;
  script.onload=()=>name==='marketLifeUI'||root[name]?resolve(root[name]):reject(Error(file+' 模組未就緒'));
  script.onerror=()=>reject(Error(file+' 載入失敗'));d.head.append(script);
 }).catch(e=>{loading.delete(name);throw e;});
 loading.set(name,pending);return pending;
}
function style(file){if(![...d.querySelectorAll('link[rel=stylesheet]')].some(x=>new URL(x.href).pathname.endsWith('/'+file))){const link=d.createElement('link');link.rel='stylesheet';link.href=new URL('./'+file+'?v=V9.30-REPORTRESTORE1',d.baseURI).href;d.head.append(link);}}
const by=id=>d.getElementById(id);
function stockSnapshot(){
 const s=root.ShitouResearchIntegration?.getCurrentStock?.(),raw=root.shitouGetLastReportV82?.();
 const code=String(raw?.stock||raw?.code||''),date=raw?.closeDate||raw?.marketDate||raw?.dataDate;
 if(!s?.analysis||!s.source||!code||s.analysis.code!==code||s.analysis.date!==date||s.analysis.validation?.technicalModelAvailable!==true)throw Error('請先完成個股盤後查詢及資料核對，不能使用前一檔或未完成行情。');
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
  if(kind==='life'){
   pages=root.ShitouLifeVisual913.build(study,{document:d,v916:true,source:s.source,display});
  }else{
   // V9.20/V9.21 magic K-line means the existing Heikin-Ashi model,
   // not the independent raw-candle attack/defense analysis.
   const model=root.ShitouLifeVisual913.model(study,{source:s.source,display});
   const page=root.ShitouHeikinAshi920.page(study,model,{document:d,release:root.ShitouReleaseV50?.displayCode,pageNumber:1,totalPages:1});
   page.title='神奇K線圖片報告';
   pages=[page];
  }
  if(!sameStock(s))throw Error('查詢已變更，請重新產生圖片');
  if(!pages?.length)throw Error('圖片內容尚未備妥');
  shared.mount();
  const shown=await root.ShitouLifeViewer94.show(pages);
  if(!sameStock(s)){shared.close();throw Error('查詢已更新，請重新產生圖片');}
  if(!shown)throw Error('圖片預覽尚未完成');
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
 const marketHost=by('marketOutlookNative')?.querySelector('.controls');
 if(marketHost){
  (async()=>{try{
   for(const [name,file] of [['ShitouMarketLifeSourceAudit96','market-life-source-audit-v96.js'],['ShitouMarketLife96','market-life-report-v96.js'],['marketLifeUI','market-life-ui-v96.js']])await dependency(name,file);
  }catch(e){const message=d.createElement('p');message.setAttribute('role','alert');message.textContent='大盤生命線報告載入失敗：'+e.message;marketHost.append(message);}})();
 }
}
if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',installReports,{once:true});else installReports();
})(globalThis);
