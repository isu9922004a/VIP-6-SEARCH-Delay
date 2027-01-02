/* V9.6: isolated index-report entry. No scanner, stock analysis or prediction inputs. */
(function(root){'use strict';
const doc=root.document;if(!doc)return;
const by=id=>doc.getElementById(id);
const tech936=root.ShitouReleaseV50?.displayCode&&['V9.36','V9.37','V9.38','V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53'].includes(root.ShitouReleaseV50.displayCode);
let settingsRequest;
function techModule(key,file){
 if(root[key])return Promise.resolve(root[key]);
 return new Promise((resolve,reject)=>{
  const script=doc.createElement('script');script.src=new URL('./'+file+'?v='+root.ShitouReleaseV50.displayCode+(['V9.37','V9.38','V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53'].includes(root.ShitouReleaseV50.displayCode)?'-READ1':'-LABELS1'),doc.baseURI).href;
  script.onload=()=>root[key]?resolve(root[key]):reject(Error(file+' 未載入'));
  script.onerror=()=>reject(Error(file+' 載入失敗'));doc.head.append(script);
 });
}
function standalonePreview(){
 if(typeof root.showInfographicPreviewV3328==='function')return;
 root.ShitouImageShareV1.mount();
 root.showInfographicPreviewV3328=root.ShitouImageShareV1.show;
 root.closeInfographicPreviewV3328=root.ShitouImageShareV1.close;
}
async function loadMarketVisual(doc){
 const dependencies=[
  ['ShitouLifeVisual972','life-line-visual-v972.js'],
  ['ShitouLifeVisual98','life-line-visual-v98.js'],
  ['ShitouLifeIntelligence913','life-line-intelligence-v913.js'],
  ['ShitouMarketLifeRisk910','market-life-risk-v910.js'],
  ['ShitouMarketLifeRisk913','market-life-risk-v913.js'],
  ['ShitouTransparency916','life-risk-transparency-v916.js'],
   ['ShitouHeikinAshi920','heikin-ashi-life-v920.js'],
   ['ShitouMarketLifeVisual913','market-life-visual-v913.js']
 ];
 for(const [key,file] of dependencies){
  if(root[key])continue;
  await new Promise((resolve,reject)=>{
   const script=doc.createElement('script');
   script.src=new URL('./'+file+'?v='+(tech936&&file==='market-life-visual-v913.js'?root.ShitouReleaseV50.displayCode+(['V9.37','V9.38','V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53'].includes(root.ShitouReleaseV50.displayCode)?'-READ1':'-LABELS1'):root.ShitouReleaseV50?.reportPreviewCacheVersion||'V9.30-REGRESSION2'),doc.baseURI).href;
   script.async=false;
   script.onload=()=>root[key]?resolve():reject(Error(file+' 載入後未提供繪圖模組'));
   script.onerror=()=>reject(Error(file+' 載入失敗'));
   doc.head.append(script);
  });
 }
 return root.ShitouMarketLifeVisual913.ready(doc);
}
function install(){
 if(by('marketLifeReportButton'))return;
 const host=by('marketAnalyzeButton')?.parentElement||doc.querySelector('.controls');if(!host)return;
 const button=doc.createElement('button');button.id='marketLifeReportButton';button.type='button';button.className='btn market-btn market-life-button';button.textContent='生命線圖片報告';
 const note=doc.createElement('p');note.id='marketLifeReportStatus';note.className='market-life-status';note.setAttribute('role','status');note.setAttribute('aria-live','polite');const magicButton=doc.createElement('button');magicButton.id='marketMagicKlineReportButton';magicButton.type='button';magicButton.className=button.className;magicButton.textContent='神奇K線圖片報告';host.append(button,magicButton);host.after(note);
 const contextButton=['V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(root.ShitouReleaseV50?.displayCode)?doc.createElement('button'):null;
 if(contextButton){contextButton.id='marketContextReportButton';contextButton.type='button';contextButton.className=button.className;contextButton.textContent='SNR 走勢品質圖片';host.append(contextButton);}
 if(tech936){
  const b=doc.createElement('button'),panel=doc.createElement('div');b.id='marketTechnicalLabels936';panel.id='marketTechnicalPanel936';
  b.type='button';b.className=button.className;b.textContent='技術標籤設定';b.disabled=true;panel.hidden=true;host.append(b);note.after(panel);
  settingsRequest=techModule('ShitouLifelineLabelSettings936','lifeline-label-settings-v936.js');
  settingsRequest.then(api=>{api.attach({button:b,panel,onChange:()=>{note.textContent='設定已儲存；重新產生圖片即可更新。';}});b.disabled=false;})
    .catch(()=>{b.hidden=true;});
 }
 // Stage 1 is a separate user-triggered factual panel. Existing research stays QA-only.
 if(root.ShitouReleaseV50?.displayCode==='V9.27'&&!by('marketFacts927')){
  const facts=doc.createElement('script');facts.src=new URL('./market-facts-v927.js?v=V9.27-STAGE1',doc.baseURI).href;
  facts.onload=()=>{if(!by('marketFacts927'))root.ShitouMarketFacts927?.mount(doc,note,source=>root.ShitouMarketLife96.validate(source),()=>root.ShitouMarketFreshness.getJSON(new URL('./data/index/TAIEX.json',doc.baseURI)));};
  doc.head.append(facts);
 }
 let revision=0,pending=false,controller=null,history=null;
 // Match the report renderer's *actual* version, not the site release label.
 // The V9.12 website may embed a V9.10 historical poster; never let its
 // verified source-expiry/export guard be skipped by that filename difference.
 const ownPreview=()=>{
  const versions=[root.ShitouReleaseV50?.displayCode,root.ShitouMarketLifeVisual913?.RELEASE].filter(Boolean);
  const filename=by('imageDownloadLink')?.download||'';
  return by('imagePreviewModal')?.classList.contains('show')&&
   (versions.some(version=>filename.startsWith('石頭少爺_'+version+'_TAIEX_')) ||
    /^石頭少爺_V9\.26_TAIEX_\d{8}_盤後趨勢研究\.png$/.test(filename));
 };
 function invalidate(message=''){revision++;controller?.abort();controller=null;pending=false;history=null;button.disabled=magicButton.disabled=false;if(contextButton)contextButton.disabled=false;button.removeAttribute('aria-busy');button.textContent='生命線圖片報告';note.textContent=message;if(ownPreview())root.closeInfographicPreviewV3328();}
 async function openReport(magic=false,contextOnly=false){
  if(pending)return;invalidate();const token=revision;pending=true;button.disabled=magicButton.disabled=true;if(contextButton)contextButton.disabled=true;button.setAttribute('aria-busy','true');button.textContent='正在建立大盤報告…';note.textContent='正在核對加權指數完成日 K 與資料來源…';controller=new AbortController();
  try{
   if(by('market-type')&&by('market-type').value!=='TAIEX')throw Error('目前僅支援台灣加權指數。');
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]),response=await fetch(new URL('./data/index/TAIEX.json',doc.baseURI),{cache:'no-store',signal});if(!response.ok)throw Error('行情讀取失敗（HTTP '+response.status+'）');const source=await response.json();if(token!==revision)return;
   const study=root.ShitouMarketLife96.evaluate(source);if(!study.sourceVerified)throw Error(study.reason||'大盤資料尚未核對');if(!study.validatedBars?.length)throw Error(study.reason||'完成日 K 不足，暫無法建立報告');
   let context=null;try{
    const {postcloseContext}=await import('./postclose-context-v955.mjs');
    context=postcloseContext(source,{index:true,rangeResearch:root.ShitouStructureContext?.confirmationResearch?.(source)});
   }catch(error){console.warn('走勢品質輔助觀察暫不可用',error.message);}if(token!==revision)return;
   if(contextOnly){
    if(!context)throw Error('走勢品質暫無可用資料');
    const {makeContextPage}=await import('./postclose-context-page-v955.mjs');
    const page=makeContextPage(context,{document:doc,code:'TAIEX',name:'台灣加權指數',date:source.closeDate,index:true});
    await doc.fonts.ready;if(token!==revision)return;
    if(!page)throw Error('輔助觀察圖片資料待核對');
    history=source;standalonePreview();root.ShitouImageShareV1.mount();
    const shown=await root.ShitouLifeViewer94.show([page]);if(token!==revision)return;
    if(!shown)throw Error('圖片預覽未完成');
    note.textContent='加權指數｜'+study.dataAsOf+'｜輔助觀察圖片已備妥。';return;
   }
   await doc.fonts.ready;if(token!==revision)return;await loadMarketVisual(doc);if(token!==revision)return;
   let technical=null;
   if(tech936&&!magic){
    for(const [key,file] of [['ShitouLifelineStructure936','lifeline-structure-v936.js'],['ShitouLifelineStructureSource936','lifeline-structure-source-v936.js'],['ShitouLifelineStructureDraw936','lifeline-structure-draw-v936.js'],['ShitouLifelineStructureReport936','lifeline-structure-report-v936.js']])await techModule(key,file);
    if(token!==revision)return;
    const pref=await (settingsRequest??techModule('ShitouLifelineLabelSettings936','lifeline-label-settings-v936.js')),state=pref.load();
    const result=root.ShitouLifelineStructureSource936.fromVerifiedRecord(source,{kind:'market',study});
    if(result)technical={result,flags:pref.resolve(state),mode:state.mode};
   }
   const pages=root.ShitouMarketLifeVisual913.build(study,{document:doc,v916:true,technical});
   if(technical){
    const z=root.ShitouLifelineStructureReport936.page(technical.result,{name:'台灣加權指數',code:'TAIEX',unit:'點',document:doc});
    if(z)pages.push(z);
   }
   if(new URLSearchParams(root.location.search).get('postmarket-study')==='1'){
    try{
     const {makeStudyPage}=await import('./postmarket-preview-v926.js?v=V9.26-RESEARCH-2B');
     const research=await makeStudyPage({source,study,marketRisk:root.ShitouMarketLifeRisk913.evaluate(study),index:true});
     if(research)pages.push(research);
    }catch(error){console.warn('盤後趨勢研究頁暫不可用',error.message);}
   }
   if(token!==revision)return;
   if(token!==revision)return;
   if(!pages.length)throw Error('圖片畫布無法使用');history=source;
   const magicIndex=pages.findIndex(p=>p.dataset?.heikinAshiAudit);if(magicIndex<0)throw Error('完整報告缺少神奇K線頁');standalonePreview();root.ShitouImageShareV1.mount();const shown=await root.ShitouLifeViewer94.show(pages,magic?magicIndex:0);if(token!==revision)return;if(!shown)throw Error('圖片預覽未完成，請重試');root.ShitouHeikinAshi920?.installJump(doc,pages);note.textContent='加權指數｜'+study.dataAsOf+'｜'+pages.length+' 頁；'+(study.sourceVolumeAudit?.uncertain?'成交股數待核對，暫不作量能確認。':'量能為集中市場成交股數。');
   if(context?.date===study.dataAsOf&&context.lines?.length)note.append(doc.createElement('br'),doc.createTextNode('盤後輔助觀察：'),...context.lines.flatMap(line=>[doc.createElement('br'),doc.createTextNode(line)]));
  }catch(e){if(token!==revision)return;if(ownPreview())root.closeInfographicPreviewV3328();history=null;note.textContent='無法建立大盤生命線報告：'+(e.name==='TimeoutError'?'行情連線逾時，請重試。':e.message);}
  finally{if(token===revision){pending=false;controller=null;button.disabled=magicButton.disabled=false;if(contextButton)contextButton.disabled=false;button.removeAttribute('aria-busy');button.textContent='生命線圖片報告';}}
 }
 button.addEventListener('click',()=>openReport(false));magicButton.addEventListener('click',()=>openReport(true));contextButton?.addEventListener('click',()=>openReport(false,true));
 for(const id of ['marketAnalyzeButton','market-refresh','market-type'])by(id)?.addEventListener(id==='market-type'?'change':'click',()=>invalidate('行情重新載入，請重新產生大盤生命線報告。'),true);
 new MutationObserver(()=>{if(doc.body.dataset.workspaceV831!=='market')invalidate();}).observe(doc.body,{attributes:true,attributeFilter:['data-workspace-v831']});
 if(by('imagePreviewModal'))new MutationObserver(()=>{if(pending&&by('imagePreviewModal')?.classList.contains('show')&&!ownPreview())invalidate('已切換其他報告；需要時請重新產生大盤生命線報告。');}).observe(by('imagePreviewModal'),{attributes:true,attributeFilter:['class']});
 // A report left open across the next official close must be regenerated before export.
 doc.addEventListener('click',e=>{if(!history||!ownPreview()||!e.target.closest('#imageDownloadLink,#imageShareButton,#lineShareSave,#life94Zip,#life94Prev,#life94Next'))return;const valid=root.ShitouMarketLife96.validate(history);if(!valid.ok){e.preventDefault();e.stopImmediatePropagation();invalidate(valid.reason+' 請重新產生報告。');}},true);
}
if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',install,{once:true});else install();
})(globalThis);

// Read-only V9.66 sidecar; preserve all original life-report handlers and script order.
if(document.getElementById('market-observations')&&globalThis.ShitouReleaseV50?.displayCode==='V9.66'){
 import(new URL('./market-rebound-entry-v966.mjs?v=V9.66-REBOUND2',document.baseURI).href).catch(error=>console.warn('真假反彈判讀暫未載入',error?.message));
}
