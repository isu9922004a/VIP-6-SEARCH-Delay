'use strict';
const openStockTools=require('./open-stock-tools-v939.cjs');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const root=path.resolve(process.env.RESEARCH_ROOT_OVERRIDE||path.join(__dirname,'../..'));
const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../fixtures/9933-worker-responses-20261022.json'),'utf8'));
const out=path.resolve(process.argv[2]||path.join(root,'../worker-browser')),before=process.argv.includes('--before'),live=process.env.LIVE_WORKER_NETWORK==='1';fs.mkdirSync(out,{recursive:true});
// A test-only replay of the exact public archive before retention pruned it.
async function replayMarketArchive(){
 const recorded=path.join(root,'data/market/archive',fixture.stock.closeDate+'.json');
 try{return await fs.promises.readFile(recorded);}catch(error){if(error.code!=='ENOENT')throw error;}
 assert.equal(fixture.stock.closeDate,'2026-10-22');
 const pin='https://raw.githubusercontent.com/isu9922004a/VIP-6-SEARCH-Delay/f58f9d9254c6b8f89352cf9994c8adbf4f773d12/data/market/archive/2026-10-22.json';
 const body=process.env.WORKER_MARKET_REPLAY_ARCHIVE?await fs.promises.readFile(process.env.WORKER_MARKET_REPLAY_ARCHIVE):await (async()=>{
  const response=await fetch(pin,{signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('Pinned market replay unavailable: '+response.status);
  return Buffer.from(await response.arrayBuffer());
 })();
 assert.equal(require('node:crypto').createHash('sha256').update(body).digest('hex'),'949d6e8580fa002df0ee25454a2b06902ca623134032b361fab210165cfdca6b');
 return body;
}
(async()=>{
 const replay=live?null:await replayMarketArchive();
 const server=http.createServer((req,res)=>{const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(root,name==='/'?'index.html':'.'+name);if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}fs.readFile(file,(err,bytes)=>{if(err){res.writeHead(404);return res.end();}res.setHeader('Content-Type',/\.m?js$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/json');res.end(bytes);});});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;const errors=[],requests=[];
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page=await browser.newPage({viewport:{width:428,height:926},deviceScaleFactor:3,isMobile:true,hasTouch:true});page.on('pageerror',e=>errors.push(e.message));
  if(!live)await page.clock.setFixedTime(new Date(fixture.stock.closeDate+'T10:00:00Z'));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.hostname==='127.0.0.1'){
    // Keep the recorded Worker replay on its original trade date.
    if(!live&&url.pathname==='/data/market/latest.json'){
     return route.fulfill({body:replay,contentType:'application/json'});
    }
    return route.continue();
   }
   requests.push(url.href);
   const respond=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
   if(url.hostname==='shitou-stock-analysis-v932.d318426.workers.dev'&&url.searchParams.get('stock')==='9933')return live?route.continue():respond(fixture.stock);
   if(url.hostname==='shitou-market-analysis-v932.d318426.workers.dev'){
    if(url.searchParams.get('market')==='ALL_STOCKS')return live?route.continue():respond(fixture.snapshot);
    if(url.searchParams.get('market')==='DEEP_SCAN'&&url.searchParams.get('codes')==='9933'&&url.searchParams.get('profile')==='DAILY_ONLY')return live?route.continue():respond(fixture.daily);
   }return route.abort();
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'load'});
  // Only stock-name resolution and unrelated external assistant fetches are stubbed.
  // The real search button, stock response mapping, wrappers, canonical fetch,
  // validation, research and image button all execute the application's own code.
  await page.evaluate(()=>{globalThis.resolveStockInput=async()=>({code:'9933',officialName:'中鼎',directory:{}});globalThis.loadShitoAssistantEvidenceV47=async()=>null;globalThis.ShitouWorkspaceV831?.select('stock');});
  await page.locator('#stockInput').fill('9933');await page.locator('#searchButton').click();
  await page.waitForFunction(()=>!!globalThis.ShitouResearchIntegration?.getCurrentStock(),{},{timeout:live?120000:25000});
  const current=await page.evaluate(()=>({analysis:ShitouResearchIntegration.getCurrentStock().analysis,metrics:ShitouResearchIntegration.getCurrentStock().metrics,summary:ShitouResearchReport.lines(ShitouResearchIntegration.getCurrentStock().analysis),version:ShitouReleaseV50.displayCode}));
  const stockEngulf=page.locator('#stockEngulfRange .engulf-range-panel');
  await stockEngulf.locator('summary').waitFor({state:'visible'});
  assert.deepEqual(await stockEngulf.evaluate(e=>({code:e.dataset.code,date:e.dataset.date,open:e.open})),{code:'9933',date:current.analysis.date,open:false});
  if(before){assert.equal(current.analysis.state,'INSUFFICIENT_DATA');}
  else{
   assert.equal(current.analysis.state,'HEALTHY_PULLBACK',current.analysis.reason);assert.equal(current.analysis.validation.historyBarCount,fixture.daily.results[0].data.dailySeries.length);
   assert.equal(current.analysis.researchBreakoutPrice,48.75);assert.equal(current.analysis.researchInvalidation,43);assert.ok(current.analysis.models.A&&current.analysis.models.B&&current.analysis.models.C&&current.analysis.models.D);
   const stockTechnical=await page.evaluate(()=>{const I=ShitouResearchIntegration,a=I.getCurrentStock().analysis,raw=shitouGetLastReportV82(),core=x=>({state:x.state,models:x.models,features:x.features,families:x.families,risks:x.risks,breakout:x.researchBreakoutPrice,invalidation:x.researchInvalidation,quality:x.dataQuality});return {single:core(a),filter:core(I.forReport({code:'9933',report:raw}))};});assert.deepEqual(stockTechnical.single,stockTechnical.filter);
   assert.match(current.analysis.validation.workerDataAudit.volumeUnitSource,/CONTRACT/);
   assert.equal(current.analysis.models.D.verification.overall,'PARTIALLY_VERIFIED');
   const images=await page.evaluate(()=>{const a=ShitouResearchIntegration.getCurrentStock().analysis,result=[];for(const stockMode of [true,false])for(const [i,p] of ShitouResearchReport.pages(a,{displayCode:ShitouReleaseV50.displayCode,stockMode}).entries()){const c=p.renderExportRegion(),ctx=c.getContext('2d');ctx.font='bold 32px "Microsoft JhengHei"';ctx.fillStyle='#ffdf93';ctx.fillText('2026-10-22 API回應重播｜非即時行情',54,580);result.push({mode:stockMode?'stock':'filter',index:i+1,url:c.toDataURL('image/png'),audit:JSON.parse(p.dataset.researchAudit)});c.width=c.height=1;}return result;});
   for(const img of images){assert.equal(img.audit.width,1284);assert.equal(img.audit.height,2778);assert.ok(img.audit.noClipping);fs.writeFileSync(path.join(out,`9933-RECORDED-${img.mode}-${img.index}.png`),Buffer.from(img.url.split(',')[1],'base64'));}
   assert.ok(images.every(x=>Array.isArray(x.audit.fields)&&x.audit.fields.length>0));assert.deepEqual(images.filter(x=>x.mode==='stock').map(x=>x.audit.fields),images.filter(x=>x.mode==='filter').map(x=>x.audit.fields));
  }
  let clicked;
  await page.evaluate(()=>{globalThis.__capturedResearchPreview=null;globalThis.strongStockShowPagesV47=(pages,options)=>{globalThis.__capturedResearchPreview={title:options.title,audits:pages.map(p=>JSON.parse(p.dataset.researchAudit))};};});
  // The workbench now mounts report actions directly; the old #researchStock card
  // is retired. Check the current user-facing preview plus the legacy report payload.
  await openStockTools(page);
  await page.locator('#stockLifeReportButton').click();
  await page.waitForFunction(()=>ShitouLifeViewer94.getState()?.pages?.length>=4&&document.getElementById('imagePreviewImg')?.naturalWidth===1284,{},{timeout:30000});
  const life=await page.evaluate(()=>JSON.parse(ShitouLifeViewer94.getState().pages[0].dataset.life98Audit));
  assert.equal(life.model.code,'9933');assert.equal(life.model.date,current.analysis.date);
  await page.evaluate(()=>{closeInfographicPreviewV3328();const I=ShitouResearchIntegration;return I.preview([I.getCurrentStock().analysis],{stockMode:true});});
  await page.waitForFunction(()=>!!globalThis.__capturedResearchPreview);clicked=await page.evaluate(()=>globalThis.__capturedResearchPreview);
  assert.equal(clicked.title,'四策略研究｜白話行動指南');assert.equal(clicked.audits[0].mode,'SINGLE_STOCK');assert.equal(clicked.audits[0].code,'9933');assert.equal(clicked.audits[0].date,current.analysis.date);assert.ok(clicked.audits[0].noClipping);const expectedFields=await page.evaluate(()=>ShitouResearchReport.view(ShitouResearchIntegration.getCurrentStock().analysis).actionGuide.summary);assert.ok(expectedFields.length>0);assert.deepEqual(clicked.audits[0].fields,expectedFields);assert.deepEqual(errors,[]);
  assert.ok(requests.some(url=>url.includes('profile=DAILY_ONLY')));assert.ok(requests.some(url=>url.includes('market=ALL_STOCKS')));
  fs.writeFileSync(path.join(out,'recorded-worker-results.json'),JSON.stringify({status:'PASS',before,live,scope:live?'Actual UI search / live project Worker network, desktop Chromium, not physical Safari':'Actual UI search / captured real Worker responses, not a physical Safari or live browser API call',capturedAt:live?new Date().toISOString():fixture.capturedAt,current,requests,errors,clicked},null,2));
  console.log(JSON.stringify({status:'PASS',before,version:current.version,state:current.analysis.state,barCount:current.analysis.validation.historyBarCount,breakout:current.analysis.researchBreakoutPrice,invalidation:current.analysis.researchInvalidation,reason:current.analysis.reason,requests:requests.length,errors}));
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
