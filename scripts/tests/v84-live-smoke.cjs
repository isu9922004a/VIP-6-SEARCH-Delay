'use strict';
const RELEASE=require('../../version-v50').displayCode;

const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const out=path.resolve(__dirname,'../../evidence/v84-live');fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});const checks=[],errors=[];
try{const page=await browser.newPage({viewport:{width:428,height:926},isMobile:true,hasTouch:true});page.on('pageerror',e=>errors.push(e.message));
 // Capture only the OS Web Share handoff; use the real published assets and data.
 await page.addInitScript(()=>{
  window.stockShareCalls=[];
  Object.defineProperty(navigator,'canShare',{configurable:true,value:request=>Array.isArray(request?.files)&&request.files.length>0});
  Object.defineProperty(navigator,'share',{configurable:true,value:async request=>{
   const file=request.files[0],active=navigator.userActivation.isActive;
   const bytes=new Uint8Array(await file.arrayBuffer());
   stockShareCalls.push({name:file.name,type:file.type,active,keys:Object.keys(request),signature:[...bytes.slice(0,3)]});
  }});
 });
 await page.goto('https://isu9922004a.github.io/VIP-6-SEARCH-Delay/?audit=V8.7.2',{waitUntil:'networkidle',timeout:60000});
 await page.waitForFunction(release=>globalThis.ShitouReleaseV50?.displayCode===release,RELEASE,{timeout:15000});
 checks.push({version:await page.evaluate(()=>ShitouReleaseV50.displayCode)});console.log('PASS deployed '+RELEASE);
 const assetFailures=await page.evaluate(async()=>{const urls=[...document.querySelectorAll('script[src],link[rel=stylesheet]')].map(e=>e.src||e.href).filter(u=>u.startsWith(location.origin));return (await Promise.all(urls.map(async url=>{try{return {url,status:(await fetch(url)).status};}catch(e){return {url,error:e.message};}}))).filter(r=>r.error||r.status!==200);});assert.deepEqual(assetFailures,[]);
 // Current deployed workspace starts on the market tab. Enter the actual stock
 // workspace before every live query; never force a hidden input or bypass search.
 async function submitStock(code){
  await page.evaluate(()=>ShitouWorkspaceV831.select('stock'));
  assert.equal(await page.evaluate(()=>ShitouWorkspaceV831.getState().tab),'stock');
  await page.locator('#stockInput').waitFor({state:'visible',timeout:15000});
  await page.locator('#stockInput').fill(code);await page.locator('#searchButton').click();
 }
 await submitStock('2313');
 await page.waitForFunction(()=>shitouGetLastReportV82()?.code==='2313'||document.querySelector('#error')?.textContent.trim(),{},{timeout:120000});
 const state=await page.evaluate(()=>({code:shitouGetLastReportV82()?.code,date:shitouGetLastReportV82()?.closeDate,error:document.querySelector('#error')?.textContent}));assert.equal(state.code,'2313',JSON.stringify(state));checks.push(state);console.log('PASS live query',state);
 await page.evaluate(()=>{ShitouWorkspaceV831.select('stock');ShitouWorkspaceV831.renderSummary();});
 await page.locator('#workspaceReportBackdrop').waitFor({state:'hidden'});
 const stockGrid=page.locator('#stockReportActionsPanel .stock-image-generator-grid');
 await stockGrid.waitFor({state:'visible'});
 // V8.7.2 layout regression: two image cards must not overlap or overflow
 // when nested inside the desktop two-column copy-actions grid.
 for(const spec of [{width:1440,expectTwo:true,maxWidth:null},{width:1440,expectTwo:false,maxWidth:460},{width:428,expectTwo:false,maxWidth:null}]){
  await page.setViewportSize({width:spec.width,height:926});
  const layout=await page.evaluate(maxWidth=>{
   const actions=document.querySelector('#stockReportActionsPanel .copy-actions'),grid=actions?.querySelector('.stock-image-generator-grid');
   if(!grid)throw Error('Stock image generator grid is missing');
   grid.style.maxWidth=maxWidth?maxWidth+'px':'';
   const box=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
   const cards=[...grid.querySelectorAll(':scope > .stock-image-generator-card')],buttons=cards.flatMap(c=>[...c.querySelectorAll('.stock-image-generator-actions button')].map(b=>({button:box(b),card:box(c)})));
   const cr=cards.map(box),inside=buttons.every(({button,card})=>button.width>0&&button.left>=card.left-2&&button.right<=card.right+2),separated=cr.length===2&&!(Math.min(cr[0].right,cr[1].right)-Math.max(cr[0].left,cr[1].left)>2&&Math.min(cr[0].bottom,cr[1].bottom)-Math.max(cr[0].top,cr[1].top)>2);
   return {cardCount:cards.length,buttonCount:buttons.length,inside,separated,twoColumns:cr.length===2&&Math.abs(cr[0].top-cr[1].top)<3,gridWidth:box(grid).width,outerWidth:box(actions).width,gridOverflow:grid.scrollWidth>grid.clientWidth+2};
  },spec.maxWidth);
  assert.equal(layout.cardCount,2,JSON.stringify(layout));assert.equal(layout.buttonCount,4,JSON.stringify(layout));
  assert.equal(layout.inside,true,'image buttons must stay inside their cards '+JSON.stringify(layout));
  assert.equal(layout.separated,true,'stock image cards must not overlap '+JSON.stringify(layout));
  assert.equal(layout.gridOverflow,false,'stock image grid must not overflow '+JSON.stringify(layout));
  assert.equal(layout.twoColumns,spec.expectTwo,'incorrect responsive card count '+JSON.stringify({spec,layout}));
  if(spec.expectTwo)assert.ok(layout.gridWidth>=layout.outerWidth-4,'nested grid must span both desktop columns: '+JSON.stringify(layout));
  const label=spec.maxWidth?'narrow-container':spec.width+'px';
  await page.locator('#stockReportActionsPanel .stock-image-generator-grid').screenshot({path:path.join(out,'export-cards-'+label+'.png')});
  checks.push({layout:label,...layout});console.log('PASS export card layout',label);
 }
 for(const mode of ['Beginner','Professional']){
  const exports=[];
  for(const marked of [false,true]){
   const id='generateStock'+mode+(marked?'Watermark':'')+'ImageButton',button=page.locator('#'+id);
   if(!await button.isVisible()){
    const more=button.locator('..').locator(':scope > .up-more-btn');if(await more.isVisible())await more.click();
   }
   await button.click();
   await page.waitForFunction(()=>{
    const image=document.querySelector('#imagePreviewImg');
    return image?.complete&&image.naturalWidth>0&&image.naturalHeight>0&&document.querySelector('#imagePreviewModal')?.classList.contains('show')&&document.querySelector('#imageDownloadLink')?.href.startsWith('blob:')&&ShitouImageShareV1.getState()?.files?.length>0;
   },null,{timeout:60000});
   const size=await page.locator('#imagePreviewImg').evaluate(img=>({width:img.naturalWidth,height:img.naturalHeight}));
   assert.equal(size.width,mode==='Beginner'?1152:1284);
   assert.ok(size.height>=(mode==='Beginner'?2458:2778)&&size.height<=16384,'full report must retain its contents at a safe height');
   const [download]=await Promise.all([page.waitForEvent('download',{timeout:15000}),page.locator('#imageDownloadLink').click()]);
   const file=path.join(out,id+'.png');await download.saveAs(file);
   const bytes=fs.readFileSync(file);
   assert.equal(bytes.readUInt32BE(0),0x89504e47);
   assert.deepEqual({width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)},size);
   assert.equal(/_防盜浮水印(?:版)?_/.test(download.suggestedFilename()),marked);
   const previous=await page.evaluate(()=>stockShareCalls.length),name=await page.evaluate(()=>ShitouImageShareV1.getState().files[0].name);
   assert.match(await page.locator('#imageShareButton').textContent(),/(?:分享到\s*LINE|分享目前圖片到\s*LINE)/);
   await page.locator('#imageShareButton').click();
   await page.waitForFunction(n=>stockShareCalls.length===n+1,previous);
   const share=await page.evaluate(()=>stockShareCalls.at(-1));
   assert.deepEqual(share,{name,type:'image/jpeg',active:true,keys:['files'],signature:[255,216,255]});
   exports.push({size,hash:crypto.createHash('sha256').update(bytes).digest('hex')});
   checks.push({button:id,bytes:bytes.length,...size,share});
   await page.evaluate(()=>closeInfographicPreviewV3328());
   console.log('PASS live report PNG and Web Share handoff',id);
  }
  assert.deepEqual(exports[0].size,exports[1].size,'watermark must not resize the export');
  assert.notEqual(exports[0].hash,exports[1].hash,'watermark must change PNG bytes');
 }
 // Independent live follow-up: a second actual stock must use the same professional template.
 await page.evaluate(()=>ShitouWorkspaceV831.closeReport());
 await submitStock('2603');
 await page.waitForFunction(()=>shitouGetLastReportV82()?.code==='2603'||document.querySelector('#error')?.textContent.trim(),{},{timeout:120000});
 const evergreen=await page.evaluate(async()=>{
   await document.fonts.ready;
   const report=shitouGetLastReportV82(),state=report&&renderStockProfessionalInfographicV51(report),audit=state&&JSON.parse(decodeURIComponent(state.dataset.layoutAudit));
   return {code:report?.code,date:report?.closeDate,close:report?.close,trend:audit?.trend,shortTrend:audit?.shortTrend,caution:audit?.momentumCaution,audit:{width:audit?.width,height:audit?.height,noOverlap:audit?.noOverlap},png:state?.toDataURL('image/png')};
 });
 assert.equal(evergreen.code,'2603',JSON.stringify({code:evergreen.code,date:evergreen.date,trend:evergreen.trend}));
 assert.equal(evergreen.trend?.verified,true,'Evergreen completed-day moving average must be verified');
 assert.ok(!/階段待確認/.test(evergreen.trend?.label||''),'Evergreen trend must not hide behind an ABC stage placeholder');
 assert.deepEqual(evergreen.audit,{width:1284,height:2778,noOverlap:true});
 if(evergreen.date==='2026-10-30'&&Math.abs(evergreen.close-271.5)<.01){
  assert.equal(evergreen.shortTrend?.label,'放量續強','2603 strong volume and 5MA trend must both be recognized');
  assert.equal(evergreen.caution?.active,true,'2603 hot RSI must retain a chase-risk warning');
  assert.ok(evergreen.caution.RSI5>=75,'2603 verified RSI5 should support the warning');
  assert.ok(Math.abs(evergreen.caution.B-270.5)<.01,'2603 B must be sourced from its real ABC');
  assert.ok(/空手先等/.test(evergreen.caution.detail),'caution should discourage chasing without a verified entry');
 }

 const png=Buffer.from(evergreen.png.split(',')[1],'base64');assert.equal(png.subarray(1,4).toString(),'PNG');
 fs.writeFileSync(path.join(out,'2603-professional.png'),png);
 assert.equal(evergreen.audit.noOverlap,true);
 checks.push({code:evergreen.code,date:evergreen.date,trend:evergreen.trend.label,short:evergreen.shortTrend?.label,caution:evergreen.caution,pngBytes:png.length});console.log('PASS live stock 2603 trend and PNG',evergreen.trend.label,evergreen.shortTrend?.label);
 // Compare actual 6756 OHLCV from the exchange-backed worker to the dual timeframe report.
 await submitStock('6756');
 await page.waitForFunction(()=>shitouGetLastReportV82()?.code==='6756'||document.querySelector('#error')?.textContent.trim(),{},{timeout:120000});
 const weifeng=await page.evaluate(async()=>{
  await document.fonts.ready;
  const report=shitouGetLastReportV82(),canvas=report&&renderStockProfessionalInfographicV51(report);
  const audit=canvas&&JSON.parse(decodeURIComponent(canvas.dataset.layoutAudit));
  return {code:report?.code,date:report?.closeDate,close:report?.close,medium:audit?.trend,short:audit?.shortTrend,audit:{width:audit?.width,height:audit?.height,noOverlap:audit?.noOverlap},png:canvas?.toDataURL('image/png')};
 });
 assert.equal(weifeng.code,'6756',JSON.stringify({date:weifeng.date,code:weifeng.code}));
 assert.equal(weifeng.medium?.verified,true,'6756 MA20 trend must be grounded in actual completed-day evidence');
 assert.equal(weifeng.short?.verified,true,'6756 must have verified completed-day MA5 and previous close');
 if(weifeng.date==='2026-10-30'&&Math.abs(weifeng.close-120)<.01){
  assert.equal(weifeng.medium.label,'偏多','6756 MA20 remained rising and below close on 10/30');
  assert.equal(weifeng.short.label,'急跌轉弱','6756 -9.43% and below MA5 must not be presented as short-term bullish');
  assert.ok(Math.abs(weifeng.short.ma5-126.6)<.15,'MA5 must match the actual daily bars');
 }
 assert.deepEqual(weifeng.audit,{width:1284,height:2778,noOverlap:true});
 const wfPng=Buffer.from(weifeng.png.split(',')[1],'base64');assert.equal(wfPng.subarray(1,4).toString(),'PNG');
 fs.writeFileSync(path.join(out,'6756-professional.png'),wfPng);
 checks.push({code:'6756',date:weifeng.date,close:weifeng.close,medium:weifeng.medium.label,short:weifeng.short.label,ma5:weifeng.short.ma5,pngBytes:wfPng.length});
 console.log('PASS live stock 6756 dual trend',weifeng.medium.label,weifeng.short.label);
 await page.goto('https://isu9922004a.github.io/VIP-6-SEARCH-Delay/market-outlook.html?audit=V8.7.2',{waitUntil:'networkidle'});await page.waitForFunction(()=>independentMarketState()?.state==='AVAILABLE',{},{timeout:45000});
 for(const id of ['marketSimpleAnalysisButton','marketSimpleAnalysisWatermarkButton']){
  await page.locator('#'+id).click();await page.waitForFunction(()=>document.querySelector('#simpleMarketReportDialog')?.open);
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#simpleMarketReportDialog a[download]').click()]);await download.saveAs(path.join(out,id+'.png'));checks.push({button:id,version:await page.locator('#simpleMarketReportDialog').evaluate(d=>JSON.parse(d.dataset.reportAudit).version)});await page.evaluate(()=>ShitouMarketSimpleReport.close());console.log('PASS live market',id);
 }
 assert.deepEqual(errors,[]);
}finally{fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({checks,errors,network:'Real deployed website and services; no response substitution'},null,2));await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

