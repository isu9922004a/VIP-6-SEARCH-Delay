'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),base='https://stock-workspace.test';
const release=require('../../version-v50.js'),manifest=require('../../data/research/manifest.json');
const out=process.argv[2];if(out)fs.mkdirSync(out,{recursive:true});
const type={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
(async()=>{
 const {atrSummary,computeTrailingStopSeries}=await import('../../atr-risk.mjs');
 const raw=require('../../data/research/'+manifest.date+'/6614.json'),windowBars=raw.canonicalBars.slice(-26);
 // Exercise the new and legacy data shapes without changing any published files.
 const {contentSha256,...releaseData}=require('../../data/price-check/latest.json');
 const latest=releaseData.records['6614'];
 const atr=latest?.state==='ALIGNED'&&releaseData.date===manifest.date?atrSummary(windowBars):null;
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{
 for(const width of [390,1440]){
  const withAtr=width===390&&atr;
  const payload=structuredClone(releaseData),record=payload.records['6614'];
  if(record){
   delete record.atr14;
   if(record.entryGuard)delete record.entryGuard.atr14;
   if(withAtr)record.atr14=Math.round(atr.atr14*1e4)/1e4;
  }
  const priceText=JSON.stringify({...payload,contentSha256:createHash('sha256').update(JSON.stringify(payload)).digest('hex')});
  const page=await browser.newPage({viewport:{width,height:width===390?844:980},isMobile:width===390,hasTouch:width===390,acceptDownloads:true});
  const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(manifest.date+'T12:20:00Z'));
  // Make the original search use its official signed archive fallback, without
  // fabricating Worker history, strategy results or signals.
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());network.push(u.href);
   if(u.origin!==base)return route.abort();
   if(u.pathname==='/data/price-check/latest.json')return route.fulfill({contentType:'application/json',body:priceText});
   const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:type[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  await page.goto(base+(['V9.40','V9.41','V9.42','V9.43','V9.45'].includes(release.displayCode)&&width===1440?'/?stock=6614':''),{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.getElementById('stockToolsMoreV939')&&globalThis.ShitouWorkspaceV831&&(!['V9.40','V9.41','V9.42','V9.43','V9.45'].includes(ShitouReleaseV50.displayCode)||globalThis.ShitouStockJumpV940));
  if(['V9.40','V9.41','V9.42','V9.43','V9.45'].includes(release.displayCode)&&width===390){
   // Exercise the same link used by archive/scan candidate cards then let the
   // original query run against the repository's real official fallback.
   await page.evaluate(()=>{
    const stockLink=ShitouStockJumpV940.create('6614');stockLink.id='stockJumpBrowserProbe';document.body.prepend(stockLink);
   });
   await page.locator('#stockJumpBrowserProbe').click();
   assert.equal(new URL(page.url()).searchParams.get('stock'),'6614');
  }else if(!['V9.40','V9.41','V9.42','V9.43','V9.45'].includes(release.displayCode)){
   await page.evaluate(()=>ShitouWorkspaceV831.select('stock'));
   await page.locator('#stockInput').fill('6614');
   await page.locator('#searchButton').click();
  }
  await page.waitForFunction(()=>globalThis.ShitouResearchIntegration?.getCurrentStock()?.analysis?.code==='6614',null,{timeout:45000});
  assert.equal(await page.evaluate(()=>ShitouReleaseV50.displayCode),release.displayCode);
  const chart=page.locator('[data-stock939-chart="ready"]');
  await chart.waitFor({timeout:12000});
  const bars=chart.locator('rect[data-kbar]');
  for(const range of [30,60,90,120]){
   await chart.locator('[data-range="'+range+'"]').click();
   assert.equal(await chart.getAttribute('data-displayed-bars'),String(range));
   assert.equal(await bars.count(),range);
  }
  assert.equal(await chart.locator('[data-line]').count(),4);
  assert.equal(await chart.locator('[data-volume-metric]').count(),4);
  const stopButton=n=>chart.locator('[data-atr-multiplier="'+n+'"]');
  const line=chart.locator('[data-line="atr-trailing"]'),metric=chart.locator('[data-atr-metric] dd');
  assert.equal(await stopButton(0).getAttribute('aria-pressed'),'true');
  assert.equal(await stopButton(2).innerText(),'2×ATR');
  assert.match(await chart.locator('[data-atr-metric]').innerText(),/日均波動 ATR\(14\)/);
  assert.equal(await line.count(),0);
  if(withAtr){
   await chart.locator('[data-atr-multiplier="2"]:enabled').waitFor({timeout:12000});
   assert.equal(await metric.innerText(),atr.atr14.toFixed(2)+' 元（'+atr.atrPct.toFixed(1)+'%・'+atr.label+'）');
   const expected=multiplier=>computeTrailingStopSeries(windowBars,{multiplier}).at(-1);
   const detail=chart.locator('.stock939-bar-detail');
   for(const n of [2,3]){
    await chart.locator('[data-range="'+(n===2?30:120)+'"]').click();
    await stopButton(n).click();
    assert.equal(await stopButton(n).getAttribute('aria-pressed'),'true');
    assert.match(await line.getAttribute('d'),/^M[\d.]+,[\d.]+( H[\d.]+ V[\d.]+){11}$/);
    assert.match(await chart.locator('.stock939-legend').innerText(),new RegExp(n+'×ATR'));
    assert.ok((await detail.innerText()).includes('移動防守 '+expected(n).stop.toFixed(2)));
    assert.equal((await detail.innerText()).includes('收盤跌破'),expected(n).broken);
    await chart.locator('.stock939-plot').press('Home');
    assert.match(await detail.innerText(),/移動防守 —/);
    await chart.locator('.stock939-plot').press('End');
    assert.ok((await detail.innerText()).includes('移動防守 '+expected(n).stop.toFixed(2)));
    if(out&&n===2)await chart.screenshot({path:path.join(out,'atr-'+width+'.png')});
   }
   await stopButton(0).click();
   assert.equal(await line.count(),0);
   assert.doesNotMatch(await detail.innerText(),/移動防守/);
  }else{
   assert.ok(await stopButton(2).isDisabled());
   assert.equal(await metric.innerText(),'—');
  }
  const today=chart.locator('[data-volume-metric="today"]');
  const volume=require('../../data/research/'+manifest.date+'/6614.json').canonicalBars.at(-1).volume;
  assert.match(await today.innerText(),/單日總成交量/);
  assert.equal(await today.locator('dd').innerText(),(volume/1000).toLocaleString('zh-TW')+' 張（'+volume.toLocaleString('zh-TW')+' 股）');
  assert.ok(await today.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  if(manifest.date==='2026-12-04')assert.match(await chart.locator('[data-volume-metric="today"]').innerText(),/4,430,322/);
  const grid=page.locator('#beginnerCommandCenterV46 .v46-level-grid');
  assert.equal(await grid.locator(':scope > .v46-level-card').count(),9);
  assert.equal(await grid.evaluate(n=>getComputedStyle(n).gridTemplateColumns.split(' ').length),3);
  assert.match(await page.locator('.v46-audience-grid').innerText(),/沒有持股[\s\S]*已經有持股/);
  assert.match(await page.locator('.stock939-opening').innerText(),/明日開盤適合度/);
  const drawer=page.locator('.stock939-research-drawer');
  assert.equal(await drawer.getAttribute('open'),null);
  assert.ok(await page.locator('#waveStockCardV49').isVisible());
  assert.ok(await page.locator('#selectionRiskCardV53247').isVisible());
  assert.equal(await drawer.locator('.stock939-research-notes').isVisible(),false);
  await drawer.locator('summary').click();
  assert.ok(await drawer.locator('.stock939-research-notes').isVisible());
  if(out)await page.screenshot({path:path.join(out,'6614-'+width+'.png'),fullPage:true});
  const core=page.locator('#stockToolsPrimaryV939'),more=page.locator('#stockToolsMoreV939');
  const coreIds=['generateStockBeginnerImageButton','generateStockProfessionalImageButton','copyReportButton','futureStockCleanButton'];
  for(const id of coreIds)assert.equal(await core.locator('#'+id).count(),1);
  assert.equal(await more.getAttribute('open'),null);
  await more.locator('summary').click();
  for(const id of ['stockLifeReportButton','stockMagicKlineReportButton','stockSimpleAnalysisButton','stockMultiResearchCsv','stockMultiResearchTxt','stockMultiResearchDrax']){
   const b=more.locator('#'+id);assert.equal(await b.count(),1);assert.ok(await b.isVisible(),id);
  }
  if(width===390){
   await more.locator('#stockLifeReportButton').click();
   await page.waitForFunction(()=>document.getElementById('imagePreviewImg')?.naturalWidth===1284&&ShitouLifeViewer94.getState()?.pages?.length>=4,null,{timeout:35000});
   const dl=page.waitForEvent('download');await page.locator('#imageDownloadLink').click();
   const local=await (await dl).path(),bytes=fs.readFileSync(local);
   assert.equal(bytes.readUInt32BE(0),0x89504e47);assert.equal(bytes.readUInt32BE(16),1284);
   await page.locator('#imagePreviewModal .image-modal-close').click();
   const csv=page.waitForEvent('download');await more.locator('#stockMultiResearchCsv').click();assert.match((await csv).suggestedFilename(),/\.csv/i);
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.ok(network.every(u=>!u.includes('mis.twse.com.tw')), 'Forbidden intraday source');
  assert.deepEqual(errors,[]);
  console.log('V939_STOCK_PASS',width,manifest.date);
  await page.close();
 }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
