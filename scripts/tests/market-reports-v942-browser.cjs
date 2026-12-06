'use strict';
// Real dated index data + genuine signed catalog; the stale case only advances the clock.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'), local='https://market-reports-v942.test/';
const live=process.env.MARKET_PNG_LIVE_ORIGIN, base=(live||local).replace(/\/?$/,'/');
const index=require('../../data/index/TAIEX.json'), forecast=require('../../data/kronos-future/TAIEX.json');
const wave='大盤波浪分析圖片', future='大盤未來K棒走勢預測（20交易日）';
const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,
   ...(live&&process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{}),args:['--no-sandbox']});
 const errors=[],checks=[];
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,ignoreHTTPSErrors:true,acceptDownloads:true});
  page.on('pageerror',e=>errors.push(e.message));
  if(!live){
   await page.clock.setFixedTime(new Date(index.closeDate+'T14:00:00Z'));
   await page.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!==new URL(base).origin)return r.abort();
    const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return r.fulfill({status:404,body:''});
    return r.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
   });
  }
  const independent=process.env.MARKET_942_MAIN_ONLY!=='1';
  const main=process.env.MARKET_942_INDEPENDENT_ONLY!=='1';
  for(const mode of [independent&&'market-outlook.html',main&&'index.html'].filter(Boolean)){
   const standalone=mode==='market-outlook.html';
   await page.goto(new URL(mode+'?reports-v942='+Date.now(),base).href,{waitUntil:'load',timeout:60000});
   if(standalone)await page.waitForFunction(()=>window.independentMarketState?.()?.state==='AVAILABLE',null,{timeout:60000});
   else{
    await page.locator('#mobileBottomDockV90 [data-mdock="market"]').click();
    await page.waitForFunction(()=>document.body.dataset.workspaceV831==='market');
    await page.waitForFunction(()=>window.independentMarketState?.()?.state==='AVAILABLE',null,{timeout:60000});
   }
   const toolbar=page.locator('section[data-market-reports-v942]');
   await toolbar.waitFor({state:'visible',timeout:30000});
   assert.equal(await toolbar.count(),1);
   assert.equal(await page.locator('#waveMarketCleanButton').count(),1);
   assert.equal(await page.locator('#futureMarketCleanButton').count(),1);
   const ids=standalone ? {wave:'waveMarketCleanButton',future:'futureMarketCleanButton'} : {wave:'waveMarketQuickButtonV942',future:'futureMarketQuickButtonV942'};
   assert.equal(await toolbar.locator('#'+ids.wave).innerText(),wave);
   assert.equal(await toolbar.locator('#'+ids.future).innerText(),future);
   assert.equal(await toolbar.evaluate(e=>!!e.closest('.ux-export-drawer')),false);
   const check=async(kind,marked)=>{
    const id=ids[kind];
    await toolbar.locator('[data-market-reports-watermark]').setChecked(marked);
    const control=toolbar.locator('#'+id), box=await control.boundingBox();
    assert.ok(box&&box.height>=44&&box.width>=44);
    await control.tap();
    const dialog=page.locator(standalone?'#simpleMarketReportDialog[open]':'#imagePreviewModal.show');
    await dialog.waitFor({state:'visible',timeout:60000});
    const img=dialog.locator(standalone?'img':'#imagePreviewImg');
    await page.waitForFunction(ind=>{const i=document.querySelector(ind?'#simpleMarketReportDialog[open] img':'#imagePreviewModal.show #imagePreviewImg');return i?.complete&&i.naturalWidth>0;},standalone,{timeout:30000});
    assert.deepEqual(await img.evaluate(async el=>{await el.decode();return [el.naturalWidth,el.naturalHeight];}),[1284,2778]);
    await page.waitForFunction(({kind,marked})=>{const a=globalThis[kind==='wave'?'ShitouWaveReport':'ShitouKronosFutureReport']?.getState()?.audit;return a?.watermarked===marked&&a?.code==='TAIEX';},{kind,marked},{timeout:30000});
    const audit=await page.evaluate(k=>globalThis[k==='wave'?'ShitouWaveReport':'ShitouKronosFutureReport'].getState()?.audit,kind);
    assert.equal(audit.code,'TAIEX');
    if(!live)assert.equal(audit.date,index.closeDate);
    assert.equal(audit.watermarked,marked);
    if(kind==='future')assert.equal(audit.model.targetDates.length,20);
    const [download]=await Promise.all([page.waitForEvent('download'),dialog.locator(standalone?'a[download]':'#imageDownloadLink').click()]);
    const bytes=fs.readFileSync(await download.path());
    assert.equal(bytes.readUInt32BE(0),0x89504e47);
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[1284,2778]);
    checks.push({mode,kind,marked,date:audit.date,sha:createHash('sha256').update(bytes).digest('hex')});
    await page.evaluate(standalone=>standalone?ShitouMarketSimpleReport.close():closeInfographicPreviewV3328(),standalone);
   };
   for(const kind of ['wave','future']){await check(kind,false);await check(kind,true);assert.notEqual(checks.at(-1).sha,checks.at(-2).sha);}
   for(const width of [360,390,428,768]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),mode+' overflow at '+width);
    for(const id of Object.values(ids).map(id=>'#'+id)){
      assert.ok(await toolbar.locator(id).evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    }
   }
   if(!live&&standalone){
    await page.clock.setFixedTime(new Date(forecast.targetDates[0]+'T07:01:00Z'));
    await toolbar.locator('#futureMarketCleanButton').tap();
    await page.waitForFunction(()=>!document.getElementById('futureMarketCleanButton').disabled);
    assert.match(await toolbar.locator('#futureMarketStatus').innerText(),/尚未|更新|重新載入/);
    assert.equal(await page.locator('#simpleMarketReportDialog[open]').count(),0);
    await page.clock.setFixedTime(new Date(index.closeDate+'T14:00:00Z'));
   }
  }
  assert.deepEqual(errors,[]);
  console.log('MARKET_REPORTS_V942_PASS',JSON.stringify(checks));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
