'use strict';
const openStockTools=require('./open-stock-tools-v939.cjs');
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const root=path.resolve(__dirname,'../..'),out=path.resolve(process.argv[2]||path.join(root,'evidence/v84'));
const fixture=require('../fixtures/multi-stock-worker-responses-20261022.json'),records=new Map(fixture.records.map(r=>[r.code,r]));
const crypto=require('node:crypto'),manifest=require('../../data/research/manifest.json'),market=require('../../data/market/latest.json');
assert.equal(manifest.date,market.tradeDateIso,'official history and market must describe the same completed session');
assert.equal(manifest.snapshotContentSha256,market.contentSha256,'official archive market identity');
function verifiedOracle(record,date){
 if(date===manifest.date){
  const entry=manifest.stocks[record.code];assert.ok(entry&&entry.code===record.code&&entry.ready===true);
  assert.equal(entry.path,date+'/'+record.code+'.json');
  const bytes=fs.readFileSync(path.join(root,'data/research',entry.path));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),entry.sha256,'exact official history bytes');
  const official=JSON.parse(bytes),quote=market.rows.find(q=>q.code===record.code);
  assert.equal(official.stock,record.code);assert.equal(official.closeDate,date);assert.equal(official.market,entry.market);
  assert.equal(quote.market,entry.market);assert.equal(quote.quoteDate.replaceAll('-',''),date.replaceAll('-',''));
  assert.equal(official.close,quote.close);
  return {source:'verified official archive',report:official};
 }
 // A recorded Worker response is a historical replay, not current-market evidence.
 assert.equal(date,record.full.closeDate,'unexpected report date: neither official archive nor recorded fixture');
 return {source:'recorded Worker replay',report:record.full};
}
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const server=http.createServer((req,res)=>{const f=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html'));if(!f.startsWith(root+path.sep)){res.writeHead(403);return res.end();}fs.readFile(f,(e,b)=>{if(e){res.writeHead(404);return res.end();}res.setHeader('Content-Type',({'.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8','.json':'application/json'})[path.extname(f)]||'application/octet-stream');res.end(b);});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;const checks=[],errors=[];
 try{
 browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const page=await browser.newPage({viewport:{width:428,height:926},isMobile:true,hasTouch:true,acceptDownloads:true});page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>{if(r.url().startsWith('blob:'))console.log('BLOB FAILED',r.url(),r.failure());});
 await page.addInitScript(()=>{
  window.reportShares=[];
  Object.defineProperty(navigator,'canShare',{configurable:true,value:({files})=>files[0] instanceof File});
  Object.defineProperty(navigator,'share',{configurable:true,value:async request=>{
   const file=request.files[0], active=navigator.userActivation?.isActive;
   const bytes=new Uint8Array(await file.arrayBuffer());
   reportShares.push({name:file.name,type:file.type,active,keys:Object.keys(request),signature:[...bytes.slice(0,3)]});
  }});
 });
 async function verifyShare(){
  const previous=await page.evaluate(()=>reportShares.length);
  await page.waitForFunction(()=>!!ShitouImageShareV1.getState());
  const expected=await page.evaluate(()=>ShitouImageShareV1.getState().files[0].name);
  const share=page.locator('#imageShareButton');
  assert.match(await share.textContent(),/(?:分享到\s*LINE|分享目前圖片到\s*LINE)/);
  const rect=await share.boundingBox();
  assert.ok(rect.y>=0&&rect.y+rect.height<=926);
  await share.click();
  await page.waitForFunction(count=>reportShares.length===count+1,previous);
  const record=await page.evaluate(()=>reportShares.at(-1));
  assert.deepEqual(record,{name:expected,type:'image/jpeg',active:true,keys:['files'],signature:[255,216,255]});
  return record;
 }
 // Follow the existing UI: dynamic export lists keep secondary actions folded.
 async function revealExport(id){const button=page.locator('#'+id);if(!await button.isVisible()){const more=button.locator('..').locator(':scope > .up-more-btn');if(await more.isVisible())await more.click();}}
 await page.route('**/*',route=>{
  const u=new URL(route.request().url()),reply=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  if(u.hostname==='127.0.0.1'){
   // A test-only seed seam; export handlers and report drawing remain production code.
   if(/\/(strong-stock-ui-v47|tower-integration)\.js$/.test(u.pathname)){
    const seam=u.pathname.endsWith('/tower-integration.js')?'setTestScan:s=>{last=s;by(\'towerImage\').onclick=()=>exportImages(false);by(\'towerZip\').onclick=()=>exportImages(true);by(\'towerCopy\').onclick=()=>navigator.clipboard.writeText(exportText(last));by(\'towerDownload\').onclick=download;render(s);},getLast:()=>last':'setTestScan:s=>{last=s;render(s);},getLast:()=>last';const source=fs.readFileSync(path.join(root,path.basename(u.pathname)),'utf8').replace('getLast:()=>last',seam);
    return route.fulfill({status:200,contentType:'text/javascript; charset=utf-8',body:source});
   }return route.continue();
  }
  if(u.hostname==='shitou-stock-analysis-v932.d318426.workers.dev'&&records.has(u.searchParams.get('stock')))return reply(records.get(u.searchParams.get('stock')).full);
  if(u.hostname==='shitou-market-analysis-v932.d318426.workers.dev'){
   if(u.searchParams.get('market')==='ALL_STOCKS')return reply(fixture.snapshot);
   if(u.searchParams.get('market')==='DEEP_SCAN')return reply({type:'MOMENTUM_DEEP_SCAN',results:(u.searchParams.get('codes')||'').split(',').map(code=>({ok:true,code,data:records.get(code)?.daily}))});
  }return route.abort();
 });
 // Replay exports on the repository index's completed date, not wall-clock today.
 await page.clock.setFixedTime(new Date(require('../../data/index/TAIEX.json').closeDate+'T14:00:00Z'));
 await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>!!globalThis.ShitouResearchIntegration,{},{timeout:10000}).catch(e=>{console.log('LOAD ERRORS',errors);throw e;});
 assert.equal(await page.evaluate(()=>applyAntiTheftWatermarkV3761.toString().includes('ShitouReportWatermark')),true,'legacy watermark entrypoint must delegate to reference style');
 await page.evaluate(names=>{globalThis.__testNames=names;globalThis.resolveStockInput=async()=>{const code=document.getElementById('stockInput').value;return {code,officialName:__testNames[code],directory:{}};};globalThis.loadShitoAssistantEvidenceV47=async()=>null;},Object.fromEntries(fixture.snapshot.rows.map(q=>[q.code,q.name])));
 for(const record of process.env.V84_SCAN_ONLY?[]:fixture.records){
  await page.evaluate(()=>{ShitouResearchIntegration.clearStockQuery();ShitouSelectionDataV2.reset();ShitouWorkspaceV831.select('stock');});
  await page.locator('#stockInput').fill(record.code);await page.locator('#searchButton').click();
  await page.waitForFunction(code=>shitouGetLastReportV82()?.code===code&&ShitouResearchIntegration.getCurrentStock()?.analysis.code===code,record.code,{timeout:30000});
  const result=await page.evaluate(async()=>{
   await document.fonts.ready;const raw=shitouGetLastReportV82(),before=JSON.stringify(raw),base=renderStockProfessionalBaseV51(raw),current=renderStockProfessionalInfographicV51(raw);
   const clean=current.toDataURL('image/png');applyAntiTheftWatermarkV3761(current,'stock');const marked=current.toDataURL('image/png');
   return {code:raw.code,name:raw.name,date:raw.closeDate,close:raw.close,lastBars:raw.dailySeries?.slice(-6),width:current.width,height:current.height,audit:current.dataset.layoutAudit,base:base.toDataURL('image/png'),clean,marked,unchanged:before===JSON.stringify(raw)};
  });
  assert.ok(result.unchanged);assert.notEqual(result.clean,result.marked,'watermark must change real pixels');
  const audit=JSON.parse(decodeURIComponent(result.audit));
  assert.equal(audit.trend?.verified,true,'verified worker MA should produce an actual trend for '+record.code+': '+JSON.stringify(audit.trend));
  assert.ok(!/階段待確認/.test(audit.trend.label),'stage placeholder must not obscure the trend');
  assert.ok(['偏多','偏空','拉回整理','弱勢整理','盤整','反彈觀察','強勢上行','結構受損'].includes(audit.trend.label),JSON.stringify(audit.trend));
  assert.equal(audit.noOverlap,true,'professional report section geometry must remain intact');
  assert.equal(audit.shortTrend?.verified,true,'completed OHLCV bars should yield a short-term state for '+record.code);
  assert.ok(!/待確認/.test(audit.shortTrend.label),'short trend must be a real condition rather than a generic placeholder');
  assert.equal(result.code,record.code);
  const oracle=verifiedOracle(record,result.date),expected=oracle.report,series=expected.dailySeries.slice(-6);
  assert.equal(result.close,expected.close,'report must match same-date closing price');
  assert.equal(series.length,6);assert.equal(series.at(-1).date,result.date);
  assert.ok(series.every((bar,i)=>bar.date<=result.date&&(!i||bar.date>series[i-1].date)));
  assert.deepEqual(result.lastBars.map(b=>[b.date,b.open,b.high,b.low,b.close,b.volume]),series.map(b=>[b.date,b.open,b.high,b.low,b.close,b.volume]),'six completed OHLCV bars must match independent same-date source');
  const lastBars=series.slice(-5),prior=series.at(-2);
  const ma5=lastBars.reduce((sum,bar)=>sum+bar.close,0)/5,change=(expected.close/prior.close-1)*100;
  result.oracle={source:oracle.source,date:result.date,close:expected.close,ma5,change};
  console.log('SHORT_MA_SOURCE',record.code,JSON.stringify(result.oracle));
  assert.ok(Math.abs(audit.shortTrend.ma5-ma5)<.02,'short MA5 must match completed OHLCV for '+record.code);
  assert.ok(Math.abs(audit.shortTrend.changePct-change)<.02,'short daily change must match completed OHLCV for '+record.code);
  if(change<=-5&&expected.close<ma5)assert.equal(audit.shortTrend.label,'急跌轉弱','sharp drop below MA5 should be prominent');
  assert.ok(decodeURIComponent(result.audit).includes('shortTrend'));
  result.trend=audit.trend;result.shortTrend=audit.shortTrend;
  for(const key of ['base','clean','marked']){const bytes=Buffer.from(result[key].split(',')[1],'base64');fs.writeFileSync(path.join(out,record.code+'-'+key+'.png'),bytes);delete result[key];}
  checks.push(result);console.log('PASS professional PNG',record.code,result.width,result.height);
  if(record.code==='9933'){
   // Exercise all four actual export controls, not merely the renderer.
   // The current stock tab renders the report and export panel inline, not in the legacy modal.
   await page.evaluate(()=>{ShitouWorkspaceV831.select('stock');ShitouWorkspaceV831.renderSummary();});
   await page.locator('#workspaceReportBackdrop').waitFor({state:'hidden'});
   await openStockTools(page);
   const grid=page.locator('#stockReportActionsPanel .stock-image-generator-grid');
   await grid.waitFor({state:'visible'});
   for(const spec of [{width:1440,max:null,two:true},{width:1440,max:460,two:false},{width:428,max:null,two:false}]){
    await page.setViewportSize({width:spec.width,height:926});
    await grid.evaluate((g,max)=>{g.style.maxWidth=max?max+'px':'';},spec.max);
    await page.waitForFunction(({two})=>{
     const g=document.querySelector('#stockReportActionsPanel .stock-image-generator-grid');
     const cards=[...g.querySelectorAll(':scope > .stock-image-generator-card')].map(c=>c.getBoundingClientRect());
     return cards.length===2&&(Math.abs(cards[0].top-cards[1].top)<3)===two;
    },spec,{timeout:5000});
    const geometry=await grid.evaluate(g=>{
     const cards=[...g.querySelectorAll(':scope > .stock-image-generator-card')];
     const core=document.getElementById('stockToolsPrimaryV939'),insideParent=(el,parent)=>{const a=el.getBoundingClientRect(),b=parent.getBoundingClientRect();return a.width>0&&a.left>=b.left-2&&a.right<=b.right+2;};
     return {grouped:!!core,cards:cards.length,buttons:cards.reduce((n,c)=>n+c.querySelectorAll('.stock-image-generator-actions button').length,0),
      coreValid:!core||['generateStockBeginnerImageButton','generateStockProfessionalImageButton'].every(id=>{const b=document.getElementById(id);return b&&core.contains(b)&&insideParent(b,core);}),
      inside:cards.every(c=>{const r=c.getBoundingClientRect();return [...c.querySelectorAll('.stock-image-generator-actions button')].every(b=>{const p=b.getBoundingClientRect();return p.width>0&&p.left>=r.left-2&&p.right<=r.right+2;});}),
      overflow:g.scrollWidth>g.clientWidth+2};
    });
    const {grouped,...checked}=geometry;
    assert.deepEqual(checked,{cards:2,buttons:grouped?2:4,coreValid:true,inside:true,overflow:false});
   }
   for(const mode of ['Beginner','Professional']){
    // The actual stock controls export a complete long image with the K-line
    // evidence appended. Measure the report and appendix independently of the
    // button/preview/download, since the appendix height depends on wrapped text.
    const oracle=await page.evaluate(async mode=>{
     await document.fonts.ready;
     const report=shitouGetLastReportV82();
     const base=(mode==='Beginner'?renderStockInfographicV46:renderStockProfessionalInfographicV51)(report);
     const full=ShitouKlineAttackReport.appendStockCanvas(base,report);
     const appendix=JSON.parse(full.dataset.klineAttackAudit||'null');
     return {base:{width:base.width,height:base.height},appendix,full:{width:full.width,height:full.height}};
    },mode);
    assert.equal(oracle.base.width,mode==='Beginner'?1152:1284,mode+' base report width');
    if(mode==='Professional')assert.equal(oracle.base.height,2778,'professional base report height');
    assert.ok(oracle.appendix?.appendHeight>0,mode+' retains the K-line evidence section');
    assert.equal(oracle.appendix.noClipping,true,mode+' K-line evidence must fit its appendix');
    assert.equal(oracle.appendix.noOverlap,true,mode+' K-line evidence must not overlap');
    assert.equal(oracle.appendix.appendTop,oracle.base.height,mode+' evidence starts after the report');
    const dimensions={width:oracle.base.width,height:oracle.base.height+oracle.appendix.appendHeight};
    assert.deepEqual(oracle.full,dimensions,mode+' complete report and appendix dimensions');
    const hashes=[];
    for(const suffix of ['','Watermark']){
     const id='generateStock'+mode+suffix+'ImageButton';
     await revealExport(id);assert.equal(await page.locator('#'+id).count(),1);await page.locator('#'+id).click();
     await page.waitForFunction(()=>{const img=document.querySelector('#imagePreviewImg');return img?.complete&&img.naturalWidth>0&&img.naturalHeight>0&&ShitouImageShareV1.getState()?.files?.length>0&&document.querySelector('#imagePreviewModal')?.classList.contains('show');},null,{timeout:60000}).catch(async error=>{console.error('STOCK_EXPORT_NOT_READY',id,await page.evaluate(()=>({note:document.getElementById('imagePreviewNote')?.textContent,message:document.getElementById('copyMessage')?.textContent,width:document.getElementById('imagePreviewImg')?.naturalWidth,height:document.getElementById('imagePreviewImg')?.naturalHeight,modal:document.getElementById('imagePreviewModal')?.classList.contains('show'),shareFiles:ShitouImageShareV1.getState()?.files?.length||0})));throw error;});
     assert.deepEqual(await page.locator('#imagePreviewImg').evaluate(img=>({width:img.naturalWidth,height:img.naturalHeight})),dimensions,id+' complete report dimensions');
     const [download]=await Promise.all([page.waitForEvent('download',{timeout:15000}),page.locator('#imageDownloadLink').click()]);
     const file=path.join(out,id+'.png');await download.saveAs(file);const bytes=fs.readFileSync(file);
     assert.equal(bytes.readUInt32BE(0),0x89504e47);assert.equal(bytes.readUInt32BE(16),dimensions.width);assert.equal(bytes.readUInt32BE(20),dimensions.height);
     assert.equal(/_防盜浮水印(?:版)?_/.test(download.suggestedFilename()),suffix==='Watermark');
     hashes.push(crypto.createHash('sha256').update(bytes).digest('hex'));
     checks.push({button:id,status:'PASS_ACTUAL_STOCK_EXPORT',share:await verifyShare()});
     await page.evaluate(()=>closeInfographicPreviewV3328());
    }
    assert.notEqual(hashes[0],hashes[1],'watermark must change downloaded PNG bytes');
   }
   await grid.evaluate(g=>{g.style.maxWidth='';});
   await page.evaluate(()=>ShitouWorkspaceV831.closeReport());
   console.log('PASS four actual stock image exports, watermark bytes, responsive cards and share');
  }
  if(record.code==='9933'&&!process.env.V84_RENDER_ONLY){
   // Legacy professional PNGs above can replay the captured 10/22 Worker result.
   // Life-line reports use the current, byte-verified archive instead of trying
   // to use an old response on the current session's clock.
   if(result.date!==manifest.date){
    await page.evaluate(()=>{ShitouWorkspaceV831.select('stock');ShitouWorkspaceV831.renderSummary();});
    await openStockTools(page);
    await page.locator('#stockLifeReportButton').click();
    await page.waitForFunction(()=>document.getElementById('restoredStockImageStatus')?.textContent.includes('請先完成個股盤後查詢及資料核對'),null,{timeout:15000});
    assert.equal(await page.locator('#imagePreviewModal.show').count(),0,'stale stock must not open a life-line report');
   }
   const current=verifiedOracle(record,manifest.date).report;
   await page.evaluate(raw=>{
    ShitouWorkspaceV831.select('stock');ShitouResearchIntegration.clearStockQuery();
    globalThis.__originalV84ReportGetter=globalThis.shitouGetLastReportV82;globalThis.shitouGetLastReportV82=()=>raw;document.getElementById('stockInput').value=raw.stock;
    ShitouResearchIntegration.captureStockQuery(raw);ShitouResearchIntegration.mountStock(raw);
    document.getElementById('result').style.display='block';ShitouWorkspaceV831.renderSummary();
   },current);
   await openStockTools(page);
   for(const [id,key] of [['stockLifeReportButton','life98Audit'],['stockMagicKlineReportButton','heikinAshiAudit']]){
    await page.locator('#'+id).click();
    await page.waitForFunction(()=>{const i=document.getElementById('imagePreviewImg');return i?.complete&&i.naturalWidth===1284&&i.naturalHeight===2778&&((pages)=>pages?.length===4||(pages?.length===5&&!!pages[4].dataset.v936StructureAudit))(ShitouLifeViewer94.getState()?.pages)&&ShitouImageShareV1.getState()?.files?.length>0;},null,{timeout:60000}).catch(async error=>{console.error('STOCK_LIFE_DIAGNOSTIC '+JSON.stringify(await page.evaluate(id=>({id,status:document.getElementById('restoredStockImageStatus')?.textContent,modal:document.getElementById('imagePreviewModal')?.classList.contains('show'),size:[document.getElementById('imagePreviewImg')?.naturalWidth,document.getElementById('imagePreviewImg')?.naturalHeight],pages:globalThis.ShitouLifeViewer94?.getState()?.pages?.map(p=>p.filename),code:globalThis.ShitouResearchIntegration?.getCurrentStock()?.analysis?.code,date:globalThis.ShitouResearchIntegration?.getCurrentStock()?.analysis?.date,errors:globalThis.ShitouResearchIntegration?.getCurrentStock()?.analysis?.validation} ),id)));throw error;});
    const identity=await page.evaluate(key=>{const v=ShitouLifeViewer94.getState();return {index:v.index,audit:JSON.parse(v.pages[v.index].dataset[key])};},key);
    if(key==='life98Audit'){assert.equal(String(identity.audit.model.code),'9933');assert.equal(identity.audit.model.date,current.closeDate);assert.equal(identity.audit.model.close,current.close);}else{assert.equal(identity.index,3);assert.equal(identity.audit.realPriceOnly,true);assert.equal(identity.audit.affectsRanking,false);}
    const [download]=await Promise.all([page.waitForEvent('download',{timeout:15000}),page.locator('#imageDownloadLink').click()]);
    const file=path.join(out,id+'.png');await download.saveAs(file);const bytes=fs.readFileSync(file);assert.equal(bytes.readUInt32BE(0),0x89504e47);assert.equal(bytes.readUInt32BE(16),1284);assert.equal(bytes.readUInt32BE(20),2778);
    checks.push({button:id,status:'PASS',bytes:bytes.length,width:1284,height:2778,share:await verifyShare()});await page.evaluate(()=>closeInfographicPreviewV3328());
   }
   for(const [id,ext] of [['stockMultiResearchCsv','.csv'],['stockMultiResearchTxt','.txt']]){
    const [d]=await Promise.all([page.waitForEvent('download',{timeout:15000}),page.locator('#'+id).click()]);assert.equal(path.extname(d.suggestedFilename()),ext);const file=path.join(out,id+ext);await d.saveAs(file);const content=fs.readFileSync(file,'utf8');assert.ok(content.includes('9933')&&content.includes(current.closeDate));checks.push({button:id,status:'PASS_TEXT_DOWNLOAD'});
   }
   await page.evaluate(()=>{globalThis.shitouGetLastReportV82=globalThis.__originalV84ReportGetter;delete globalThis.__originalV84ReportGetter;});
  }
 }
 if(process.env.V84_RENDER_ONLY){assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'report-checks.json'),JSON.stringify({checks,errors,scope:'Seven stocks; final reference professional renderer and real PNG pixel differences'},null,2));return;}
 // Retained V84 first/third strategy exports use recorded scans; replaced
 // daytrade, tower and restaurant UI are covered by their current-model
 // dedicated browser workflows (nextday-daytrade, main-force-v971, low-base).
 // Do not install obsolete controls into the release DOM.
 const scans=JSON.parse(require('zlib').gunzipSync(fs.readFileSync(path.join(root,'scripts/fixtures/v84-scan-recordings.json.gz'))));
 await page.evaluate(s=>{lastMomentumScanDataV3762=s.main;STRONG_STOCK_TEST_API_V47.setTestScan(s.strong);document.querySelectorAll('#strongStockResult .watermark-image-btn').forEach((b,i)=>b.id='testStrongWatermark'+i);},scans);
 for(const [filter,ids] of [['momentum',['generateMomentumImageButton','generateMomentumWatermarkImageButton','downloadMomentumAllCandidatesImageButton','downloadMomentumAllCandidatesImageWatermarkButton']],['strong',['strongStockTopImage','strongStockAllImage','testStrongWatermark0','testStrongWatermark1']]]){
  await page.evaluate(filter=>{ShitouWorkspaceV831.select('filters',filter);document.getElementById(filter==='momentum'?'momentumResult':'strongStockResult').style.display='block';},filter);
  for(const id of ids){
   const button=page.locator('#'+id);assert.equal(await button.count(),1,id);await revealExport(id);
   const visible=await button.isVisible();
   // Hidden historical handlers remain regression-tested as handlers, not as
   // claimed user-visible controls. Current strategy navigation is checked below.
   if(visible)await button.click();else await button.evaluate(b=>b.click());
   await page.waitForFunction(()=>document.querySelector('#imagePreviewModal')?.classList.contains('show')&&document.querySelector('#imageDownloadLink')?.href.startsWith('blob:')&&ShitouImageShareV1.getState()?.files?.length>0,null,{timeout:45000});
   const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#imageDownloadLink').click()]);const file=path.join(out,id+'.png');await download.saveAs(file);const bytes=fs.readFileSync(file);assert.equal(bytes.readUInt32BE(0),0x89504e47);
   checks.push({button:id,status:'PASS',visible,bytes:bytes.length,width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),share:await verifyShare()});await page.evaluate(()=>closeInfographicPreviewV3328());
  }
 }
 for(const [filter,id] of Object.entries({momentum:'momentumScanButton',daytrade:'dayTradeScanButton',strong:'strongStockScanButton',mainforce:'mainForceLifelineRun',lowbase:'lowBaseRun',macdplus:'macdPlusScanButton'})){
  await page.locator('[data-mdock="strategies"]').click();await page.locator('[data-msheet-filter="'+filter+'"]').click();assert.equal(await page.locator('#'+id).count(),1);assert.ok(await page.locator('#'+id).isVisible());assert.equal(await page.evaluate(()=>ShitouWorkspaceV831.getState().filter),filter);checks.push({strategy:filter,status:'PASS_CURRENT_ENTRY'});
 }
 await page.locator('[data-mdock="market"]').click();
 for(const id of ['marketLifeReportButton','marketMagicKlineReportButton']){
  await page.locator('#'+id).click();await page.waitForFunction(()=>document.getElementById('imagePreviewImg')?.naturalWidth===1284&&((pages)=>pages?.length===4||(pages?.length===5&&!!pages[4].dataset.v936StructureAudit))(ShitouLifeViewer94.getState()?.pages)&&ShitouImageShareV1.getState()?.files?.length>0,null,{timeout:60000});
  const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#imageDownloadLink').click()]);const file=path.join(out,id+'.png');await d.saveAs(file);const bytes=fs.readFileSync(file);assert.equal(bytes.readUInt32BE(0),0x89504e47);assert.equal(bytes.readUInt32BE(16),1284);assert.equal(bytes.readUInt32BE(20),2778);checks.push({button:id,status:'PASS',share:await verifyShare()});await page.evaluate(()=>closeInfographicPreviewV3328());
 }
 for(const width of [390,428,1440]){await page.setViewportSize({width,height:926});await page.evaluate(()=>ShitouWorkspaceV831.select('stock'));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'viewport overflow '+width);await page.screenshot({path:path.join(out,'home-'+width+'.png')});}
 await page.screenshot({path:path.join(out,'home-mobile.png')});
 assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'report-checks.json'),JSON.stringify({checks,errors,scope:'Seven stock reference renderers, current stock/index PNG and CSV/TXT exports, retained first/third scan exports, current six strategy entries; replaced strategy exports have dedicated current-model workflows'},null,2));
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
