'use strict';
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
 const page=await browser.newPage({viewport:{width:428,height:926},isMobile:true,hasTouch:true});page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>{if(r.url().startsWith('blob:'))console.log('BLOB FAILED',r.url(),r.failure());});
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
  assert.match(await share.textContent(),/分享到 LINE/);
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
  if(u.hostname==='shitou-agent-fib-api.d318426.workers.dev'&&records.has(u.searchParams.get('stock')))return reply(records.get(u.searchParams.get('stock')).full);
  if(u.hostname==='shitou-taiwanmarket-api.d318426.workers.dev'){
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
  if(record.code==='9933'&&!process.env.V84_RENDER_ONLY){
   await page.evaluate(()=>ShitouWorkspaceV831.openReport('full'));
   for(const id of ['generateStockBeginnerImageButton','generateStockBeginnerWatermarkImageButton','generateStockProfessionalImageButton','generateStockProfessionalWatermarkImageButton','generateThreePanImageButton','generateThreePanWatermarkImageButton','generateTowerStockImageButton','generateTowerStockWatermarkImageButton']){
    await revealExport(id);await page.locator('#'+id).click();
    await page.waitForFunction(()=>document.querySelector('#imagePreviewModal')?.classList.contains('show')&&document.querySelector('#imagePreviewImg')?.complete&&document.querySelector('#imageDownloadLink')?.href.startsWith('blob:'),{},{timeout:30000});
    
    const [download]=await Promise.all([page.waitForEvent('download',{timeout:15000}),page.locator('#imageDownloadLink').click({timeout:7000})]);
    const file=path.join(out,id+'.png');await download.saveAs(file);const bytes=fs.readFileSync(file);
    assert.equal(bytes.subarray(1,4).toString(),'PNG');assert.ok(bytes.readUInt32BE(16)>=1152);if(/Professional|ThreePan|TowerStock/.test(id))assert.equal(bytes.readUInt32BE(16),1284);
    checks.push({button:id,status:'PASS',bytes:bytes.length,width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),share:await verifyShare()});
    await page.evaluate(()=>closeInfographicPreviewV3328());console.log('PASS button download',id);
   }
   await page.evaluate(()=>ShitouWorkspaceV831.closeReport());
  }
 }
 if(process.env.V84_RENDER_ONLY){assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'report-checks.json'),JSON.stringify({checks,errors,scope:'Seven stocks; final reference professional renderer and real PNG pixel differences'},null,2));return;}
 const scans=JSON.parse(require('zlib').gunzipSync(fs.readFileSync(path.join(root,'scripts/fixtures/v84-scan-recordings.json.gz'))));
 await page.evaluate(s=>{
  lastMomentumScanDataV3762=s.main;lastDayTradeScanDataV1=s.daytrade;
  STRONG_STOCK_TEST_API_V47.setTestScan(s.strong);
  // V9.7 replaced the fourth UI. Exercise archived tower exports in an isolated legacy fixture,
  // without restoring old controls or scan handlers in the shipped application.
  globalThis.__v84ModernTowerPanel=document.getElementById('towerGoldPanel');const legacy=document.createElement('section');legacy.id='towerGoldPanel';legacy.innerHTML=ShitouTowerDesign.controls();__v84ModernTowerPanel.replaceWith(legacy);ShitouTowerIntegration.setTestScan(s.tower);
  document.querySelectorAll('#strongStockResult .watermark-image-btn').forEach((b,i)=>b.id='testStrongWatermark'+i);
  // Archived 6-gate restaurant fixtures cannot masquerade as the signed V9.1 2560 model.
  const core=ShitouStrategy2560,scanner=ShitouStrategy2560Scanner;
  const empty=scanner.finish({...s.restaurant,model:core.MODEL,date:s.restaurant.date||'2026-10-22',dataDate:s.restaurant.date||'2026-10-22',results:[],candidates:[],planned:0,attempted:0,parsed:0,universe:0,deferred:0,excluded:[],issues:[],sessionOffset:0,requestedMode:'100',marketCoverageReady:false,stopped:false});
  ShitouRestaurantUI.render(scanner.snapshot(empty));
 },scans);
 for(const [filter,ids] of [
  ['momentum',['generateMomentumImageButton','generateMomentumWatermarkImageButton','downloadMomentumAllCandidatesImageButton','downloadMomentumAllCandidatesImageWatermarkButton']],
  ['daytrade',['generateDayTradeImageButton','generateDayTradeWatermarkImageButton','downloadDayTradeAllCandidatesImageButton','downloadDayTradeAllCandidatesImageWatermarkButton']],
  ['strong',['strongStockTopImage','strongStockAllImage','testStrongWatermark0','testStrongWatermark1']],['tower',['towerImage']]
 ]){
  await page.evaluate(filter=>{ShitouWorkspaceV831.select('filters',filter);const ids={momentum:'momentumResult',daytrade:'dayTradeResult',strong:'strongStockResult',tower:'towerGoldPanel'};document.getElementById(ids[filter]).style.display='block';},filter);
  for(const id of ids){
   await revealExport(id);await page.locator('#'+id).click();
   await page.waitForFunction(()=>document.querySelector('#imagePreviewModal')?.classList.contains('show')&&document.querySelector('#imageDownloadLink')?.href.startsWith('blob:'),{},{timeout:45000});
   const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#imageDownloadLink').click()]);const file=path.join(out,id+'.png');await download.saveAs(file);const bytes=fs.readFileSync(file);assert.equal(bytes.subarray(1,4).toString(),'PNG');
   checks.push({button:id,status:'PASS',bytes:bytes.length,width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),share:await verifyShare()});await page.evaluate(()=>closeInfographicPreviewV3328());console.log('PASS scan button',id);
  }
 }
 await page.evaluate(()=>ShitouWorkspaceV831.select('filters','restaurant'));
 for(const id of ['restaurantImage','restaurantAllImages']){assert.equal(await page.locator('#'+id).isEnabled(),false);checks.push({button:id,status:'PASS_EMPTY_GUARD'});}
 // Positive V9.2 regression: use the production 2560 three-rule contract with auditable completed synthetic bars.
 await page.evaluate(({s,f})=>{
  const core=ShitouStrategy2560,scanner=ShitouStrategy2560Scanner;
  const snapshotDate=ShitouSelectionDataV2.getSnapshot?.()?.date;
  // Keep unrelated old scan exports usable; align only these synthetic test bars
  // to the existing completed snapshot instead of resetting shared state.
  if(snapshotDate&&snapshotDate!==f.date){
   const dates=[],d=new Date(snapshotDate+'T00:00:00Z'),n=f.report.canonicalBars.length;
   while(dates.length<n){if(![0,6].includes(d.getUTCDay()))dates.unshift(d.toISOString().slice(0,10));d.setUTCDate(d.getUTCDate()-1);}
   f.report.canonicalBars.forEach((bar,i)=>bar.date=dates[i]);
   f.report.dailySeries.forEach((bar,i)=>bar.date=dates[i]);
   f.report.expectedTradingDates=dates;f.report.closeDate=snapshotDate;
   f.date=snapshotDate;f.options.asOf=snapshotDate;
   Object.assign(f.options.quote,f.report.canonicalBars.at(-1),{quoteDate:snapshotDate});
  }
  const c=core.evaluate(f.report,f.options);
  if(!core.qualifies(c))throw Error('2560 synthetic test fixture did not pass the actual three rules');
  const restaurant=scanner.finish({...s.restaurant,model:core.MODEL,date:f.date,dataDate:f.date,
   sessionOffset:0,requestedMode:'100',marketCoverageReady:false,marketSnapshotFingerprint:null,
   results:[c],planned:1,attempted:1,parsed:1,universe:1,deferred:0,excluded:[],issues:[],stopped:false});
  ShitouRestaurantUI.render(scanner.snapshot(restaurant));
  lastMarketReportData=s.market;
 },{s:scans,f:require('../strategy-2560-fixture.cjs').fixture(undefined,'9999')});
 for(const [filter,id] of [['restaurant','restaurantImage'],['restaurant','restaurantAllImages'],['market','generateMarketImageButton'],['market','generateMarketWatermarkImageButton']]){
  await page.evaluate(filter=>{ShitouWorkspaceV831.select(filter==='market'?'market':'filters',filter);if(filter==='market')document.getElementById('marketResult').style.display='block';},filter);
  await revealExport(id);await page.locator('#'+id).click();await page.waitForFunction(()=>document.querySelector('#imagePreviewModal')?.classList.contains('show')&&document.querySelector('#imageDownloadLink')?.href.startsWith('blob:'),{},{timeout:30000});
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#imageDownloadLink').click()]);await download.saveAs(path.join(out,id+'.png'));checks.push({button:id,status:'PASS',fixture:filter==='restaurant'?'SYNTHETIC':'RECORDED',share:await verifyShare()});console.log('PASS additional button',id);
  await page.evaluate(()=>closeInfographicPreviewV3328());
 }
 await page.evaluate(()=>{globalThis.__clipboardPng=0;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async items=>{const blob=await items[0].getType('image/png');if(blob.size>0)globalThis.__clipboardPng++;}}});ShitouWorkspaceV831.select('filters','daytrade');});
 for(const id of ['copyDayTradeTop8ImageButton','copyDayTradeTop8ImageWatermarkButton','copyDayTradeAllCandidatesImageButton','copyDayTradeAllCandidatesImageWatermarkButton']){
  const before=await page.evaluate(()=>__clipboardPng);await revealExport(id);await page.locator('#'+id).click();await page.waitForFunction(before=>__clipboardPng>before,before);checks.push({button:id,status:'PASS_PNG_CLIPBOARD'});await page.evaluate(()=>closeInfographicPreviewV3328());console.log('PASS image clipboard',id);
 }
 await page.evaluate(()=>ShitouWorkspaceV831.select('filters','tower'));
 const [towerZip]=await Promise.all([page.waitForEvent('download'),page.locator('#towerZip').click()]);const zipPath=path.join(out,'tower-complete.zip');await towerZip.saveAs(zipPath);assert.equal(fs.readFileSync(zipPath).subarray(0,2).toString(),'PK');checks.push({button:'towerZip',status:'PASS'});
 // Exercise the original text export controls as well as the PNG controls above.
 await page.context().grantPermissions(['clipboard-read','clipboard-write']);await page.evaluate(()=>{globalThis.__textCopies=[];navigator.clipboard.writeText=async text=>{__textCopies.push(String(text));};const original=document.execCommand.bind(document);document.execCommand=(command,...args)=>{const value=document.activeElement?.value||getSelection()?.toString()||'',ok=original(command,...args);if(command==='copy'&&ok)__textCopies.push(String(value));return ok;};});
 const textCopies=[['stock','#copyReportButton'],['stock','#copyNewbieButton'],['stock','#copyThreePanReportButton'],['stock','#copyTowerStockReportButton'],['momentum','#copyMomentumReportButton'],['momentum','#copyMomentumFullPart1Button'],['momentum','#copyMomentumFullPart2Button'],['daytrade','#copyDayTradeReportButton'],['daytrade','[onclick="copyDayTradeReportPartV1(1)"]'],['daytrade','[onclick="copyDayTradeReportPartV1(2)"]'],['strong','[onclick="copyStrongStockTextV47()"]'],['tower','#towerCopy'],['restaurant','#restaurantCopy'],['market','#copyMarketReportButton']];
 async function exportTab(filter){await page.evaluate(filter=>{ShitouWorkspaceV831.closeReport();ShitouWorkspaceV831.select(filter==='stock'?'stock':filter==='market'?'market':'filters',filter);if(filter==='stock')ShitouWorkspaceV831.openReport('full');const ids={momentum:'momentumResult',daytrade:'dayTradeResult',strong:'strongStockResult',market:'marketResult'};if(ids[filter])document.getElementById(ids[filter]).style.display='block';},filter);}
 for(const [filter,selector] of textCopies){await exportTab(filter);const b=page.locator(selector);if(!await b.isVisible()){const more=b.locator('..').locator(':scope > .up-more-btn');if(await more.isVisible())await more.click();}console.log('TRY text clipboard',selector);const n=await page.evaluate(()=>__textCopies.length);await b.click();await page.waitForFunction(n=>__textCopies.length>n,n);assert.ok(await page.evaluate(()=>__textCopies.at(-1).trim().length>0));checks.push({button:selector,status:'PASS_TEXT_CLIPBOARD'});console.log('PASS text clipboard',selector);}
 for(const [filter,selector] of [['stock','#downloadTowerStockReportButton'],['momentum','#downloadMomentumFullReportButton'],['daytrade','#downloadDayTradeFullReportButton'],['strong','[onclick="downloadStrongStockTextV47()"]'],['tower','#towerDownload'],['restaurant','#restaurantText'],['restaurant','#restaurantJSON']]){await exportTab(filter);const b=page.locator(selector);if(!await b.isVisible()){const more=b.locator('..').locator(':scope > .up-more-btn');if(await more.isVisible())await more.click();}const [d]=await Promise.all([page.waitForEvent('download'),b.click()]);const file=path.join(out,'text-'+checks.length+path.extname(d.suggestedFilename()));await d.saveAs(file);assert.ok(fs.statSync(file).size>0);checks.push({button:selector,status:'PASS_TEXT_DOWNLOAD',originalFilenameLength:d.suggestedFilename().length});console.log('PASS text download',selector);}
 await page.evaluate(()=>ShitouWorkspaceV831.closeReport());
 await page.evaluate(()=>{document.getElementById('towerGoldPanel').replaceWith(__v84ModernTowerPanel);});
 for(const width of [390,428,1440]){await page.setViewportSize({width,height:926});await page.evaluate(()=>ShitouWorkspaceV831.select('stock'));assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'viewport overflow '+width);await page.screenshot({path:path.join(out,'home-'+width+'.png')});}
 await page.screenshot({path:path.join(out,'home-mobile.png')});
 assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'report-checks.json'),JSON.stringify({checks,errors,scope:'Recorded worker responses through real query buttons; report renderers and PNG pixels'},null,2));
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
