'use strict';
const openStockTools=require('./open-stock-tools-v939.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),out=path.resolve(process.argv[2]||'/tmp/v95-ui');fs.mkdirSync(out,{recursive:true});
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name)));
const release=read('data/nextday-daytrade/latest.json');
const raw=read('data/research/2026-11-17/5013.json');
// Use the released strategy set rather than resurrecting retired V9.5 panels.
// Scanner calculations and dedicated acceptance workflows remain unchanged.
const strategies=[
 ['momentum','momentumScanButton',/主升段/],['daytrade','dayTradeScanButton',/當沖標的/],
 ['strong','strongStockScanButton',/強勢飆股/],['mainforce','mainForceLifelineRun',/主力生命線成本/],
 ['lowbase','lowBaseRun',/低位階帶量突破/],['macdplus','macdPlusScanButton',/MACD\+/]
];
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});const checks=[],errors=[];try{
 const base='https://v95-ui.test';
 async function open(width){
  const mobile=width<1000;
  const page=await browser.newPage({viewport:{width,height:mobile?926:1000},isMobile:mobile,hasTouch:mobile,acceptDownloads:true});
  page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(release.date+'T12:30:00Z'));
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());if(u.origin!==base)return r.abort();
   const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return r.fulfill({status:404,body:''});
   return r.fulfill({contentType:({'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  await page.goto(base,{waitUntil:'load'});
  await page.waitForFunction(()=>!!globalThis.ShitouWorkspaceV831&&!!document.getElementById('stockLifeReportButton')&&!!document.getElementById('mobileBottomDockV90'));
  assert.equal(await page.evaluate(()=>ShitouReleaseV50.displayCode),require('../../version-v50.js').displayCode);
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.viewportMode),mobile?'mobile':'desktop');
  return page;
 }
 async function choose(page,width,key,label){
  if(width<1000){
   await page.locator('[data-mdock="strategies"]').click();
   await page.locator('[data-msheet-filter="'+key+'"]').click();
  }else await page.locator('.up-nav a').filter({hasText:label}).click();
  await page.waitForFunction(key=>ShitouWorkspaceV831.getState().tab==='filters'&&ShitouWorkspaceV831.getState().filter===key,key);
 }
 async function bind(page){
  await page.evaluate(raw=>{
   ShitouWorkspaceV831.select('stock');ShitouResearchIntegration.clearStockQuery();
   globalThis.shitouGetLastReportV82=()=>raw;
   document.getElementById('stockInput').value=String(raw.stock||raw.code);
   ShitouResearchIntegration.captureStockQuery(raw);ShitouResearchIntegration.mountStock(raw);
   document.getElementById('result').style.display='block';ShitouWorkspaceV831.renderSummary();
  },raw);
 }
 for(const width of [428,390,360,1440]){
  const page=await open(width),mobile=width<1000;
  assert.equal(await page.locator('.up-nav').isVisible(),!mobile);
  assert.equal(await page.locator('#mobileBottomDockV90').isVisible(),mobile);
  if(mobile){
   assert.deepEqual(await page.locator('#mobileBottomDockV90 [data-mdock]').evaluateAll(nodes=>nodes.map(n=>n.dataset.mdock)),['market','stock','chips','strategies']);
   await page.locator('[data-mdock="market"]').click();assert.equal(await page.evaluate(()=>ShitouWorkspaceV831.getState().tab),'market');
   await page.locator('[data-mdock="chips"]').click();assert.equal(await page.evaluate(()=>ShitouWorkspaceV831.getState().filter),'chips');
   await page.locator('[data-mdock="stock"]').click();assert.equal(await page.evaluate(()=>ShitouWorkspaceV831.getState().tab),'stock');
  }
  for(const [key,id,label] of strategies){
   await choose(page,width,key,label);
   const button=page.locator('#'+id);await button.waitFor({state:'visible'});
   const size=await button.boundingBox();assert.ok(size.height>=44,key+' scan touch target at '+width);
   for(const [other,otherId] of strategies)if(other!==key)assert.equal(await page.locator('#'+otherId).isVisible(),false,other+' panel leaked into '+key);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),key+' horizontal overflow at '+width);
  }
  await bind(page);
  await openStockTools(page);
  for(const id of ['stockLifeReportButton','stockMagicKlineReportButton','stockSimpleAnalysisButton','stockMultiResearchCsv','stockMultiResearchTxt']){
   const b=page.locator('#'+id);assert.equal(await b.count(),1,id);assert.ok(await b.isVisible(),id+' at '+width);
  }
  assert.ok(await page.locator('#stockReportActionsPanel').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.screenshot({path:path.join(out,'stock-'+width+'.png')});
  checks.push(width+': mobile/desktop navigation, six isolated strategy panes and stock research actions');
  if(width===428){
   const status=page.locator('#restoredStockImageStatus'),button=page.locator('#stockLifeReportButton');
   await button.click();
   await page.waitForFunction(()=>{const i=document.getElementById('imagePreviewImg');return i?.complete&&i.naturalWidth===1284&&i.naturalHeight===2778&&((pages)=>pages?.length===4||(pages?.length===5&&!!pages[4].dataset.v936StructureAudit))(ShitouLifeViewer94.getState()?.pages)&&ShitouImageShareV1.getState()?.files?.length>0;},null,{timeout:60000});
   assert.match(await status.textContent(),/5013｜2026-11-17/);
   assert.equal(await page.evaluate(()=>JSON.parse(ShitouLifeViewer94.getState().pages[0].dataset.life98Audit).model.code),'5013');
   const pending=page.waitForEvent('download');await page.locator('#imageDownloadLink').click();const png=await pending;
   await png.saveAs(path.join(out,'5013-life.png'));const bytes=fs.readFileSync(path.join(out,'5013-life.png'));
   assert.equal(bytes.readUInt32BE(0),0x89504e47);assert.equal(bytes.readUInt32BE(16),1284);assert.equal(bytes.readUInt32BE(20),2778);
   await page.locator('#imagePreviewModal .image-modal-close').click();
   assert.equal(await page.evaluate(()=>ShitouImageShareV1.getState()),null);
   if(['V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(require('../../version-v50.js').displayCode)){
    const contextButton=page.locator('#stockContextReportButton');assert.ok(await contextButton.isVisible());
    await contextButton.click();
    await page.waitForFunction(()=>{const p=ShitouLifeViewer94.getState()?.pages;const i=document.getElementById('imagePreviewImg');return p?.length===1&&!!p[0].dataset.postcloseContextAudit&&i?.complete&&i.naturalWidth===1284&&i.naturalHeight===2778;},null,{timeout:60000});
    const audit=await page.evaluate(()=>JSON.parse(ShitouLifeViewer94.getState().pages[0].dataset.postcloseContextAudit));
    assert.equal(audit.code,'5013');assert.equal(audit.date,'2026-11-17');assert.equal(audit.affectsRanking,false);
    await page.locator('#imagePreviewModal .image-modal-close').click();
   }
   await page.locator('#stockInput').fill('2330');await button.click();
   await page.waitForFunction(()=>/輸入已變更|請先完成/.test(document.getElementById('restoredStockImageStatus').textContent));
   assert.equal(await page.evaluate(()=>document.getElementById('imagePreviewModal').classList.contains('show')),false);
   assert.equal(await page.evaluate(()=>ShitouImageShareV1.getState()),null);
   await page.evaluate(()=>ShitouResearchIntegration.clearStockQuery());
   await button.click();await page.waitForFunction(()=>/請先完成/.test(document.getElementById('restoredStockImageStatus').textContent));
   checks.push('verified original PNG, changed input and absent data cannot reuse previous report');
   // Hold the real scanner request; verify cancellation, mutual exclusion,
   // duplicate-click protection and fail-closed behavior without fabricating data.
   await choose(page,width,'daytrade',/當沖標的/);
   // Entering the panel also loads its passive archived ranking. Finish that
   // read before counting requests from the explicit scanner button.
   const rank=page.locator('.postclose-rank933[data-strategy="2"]');
   const scan=page.locator('#dayTradeScanButton');
   await scan.scrollIntoViewIfNeeded();
   if(await rank.count()){
    await rank.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>Boolean(document.querySelector('.postclose-rank933[data-strategy="2"]')?.dataset.state));
   }
   let requests=0,releaseHeld,arrive;
   const arrived=new Promise(r=>arrive=r),held=new Promise(r=>releaseHeld=r);
   const pattern='**/data/market/latest.json';
   await page.route(pattern,async r=>{requests++;arrive();await held;await r.abort().catch(()=>{});});
   await scan.click();await arrived;
   assert.equal(await scan.isDisabled(),true);assert.equal(await scan.getAttribute('aria-busy'),'true');
   await scan.evaluate(b=>{b.click();b.click();});assert.equal(requests,1);
   for(const [key,id] of strategies)if(key!=='daytrade')assert.equal(await page.locator('#'+id).isDisabled(),true);
   await page.locator('#dayTradeStopButton').click();releaseHeld();
   await page.waitForFunction(()=>!document.getElementById('dayTradeScanButton').disabled&&document.getElementById('dayTradeError').textContent.includes('已停止'));
   assert.equal(await page.locator('#dayTradeResult').isVisible(),false);
   assert.equal(await page.locator('#copyDayTradeReportButton').isDisabled(),true);
   await page.unroute(pattern);await page.route(pattern,r=>r.fulfill({status:503,body:''}));
   await scan.click();await page.waitForFunction(()=>!document.getElementById('dayTradeScanButton').disabled&&document.getElementById('dayTradeError').textContent.includes('資料尚未發布'));
   assert.equal(await page.locator('#dayTradeResult').isVisible(),false);
   assert.equal(await page.locator('#copyDayTradeReportButton').isDisabled(),true);
   checks.push('daytrade real scan, busy, duplicate protection, stop, unavailable data and recovery');
  }
  await page.close();
 }
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({status:'PASS',checks,errors,physicalIPhone:false,realLINEApp:false},null,2));
 assert.deepEqual(errors,[]);console.log('V95_UI_PASS '+JSON.stringify(checks));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
