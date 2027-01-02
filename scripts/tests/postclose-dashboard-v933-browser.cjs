const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),history=require('../../data/index/TAIEX.json');
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'};
const server=http.createServer((req,res)=>{
 const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
 if(!p.startsWith(root+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404).end();return;}
 res.writeHead(200,{'content-type':mime[path.extname(p)]||'application/octet-stream'});
 fs.createReadStream(p).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:3,hasTouch:true});
  const page=await context.newPage();
  await page.clock.setFixedTime(new Date(history.closeDate+'T22:00:00+08:00'));
  const origin='http://127.0.0.1:'+server.address().port;
  await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
  await page.locator('section.postclose-brief933 dl').waitFor({timeout:20000});
  assert.match(await page.locator('section.postclose-brief933').innerText(),new RegExp(history.closeDate));
  assert.match(await page.locator('section.postclose-brief933').innerText(),/集中市場成交股數[\s\S]*集中市場成交金額[\s\S]*上市股票廣度/);
  assert.doesNotMatch(await page.locator('section.postclose-brief933').innerText(),/壓／撐／預\s*尚未核驗／尚未核驗／尚未核驗/);
  assert.ok((await page.locator('.postclose-risk933').innerText()).trim().length>8);
  if(history.closeDate==='2026-12-03'){
   const text=await page.locator('section.postclose-brief933').innerText();
   assert.match(text,/41,930[.]03 點/);
   assert.match(text,/43,221[.]93 點/);
   assert.match(text,/大盤目前偏強/);
  }
  assert.equal(await page.locator('.postclose-rank933').count(),6);
  const overflow=await page.locator('section.postclose-brief933').evaluate(el=>el.scrollWidth-el.clientWidth);
  assert.ok(overflow<=1,'Mobile summary must not introduce horizontal overflow');
  assert.equal(await page.locator('#marketLifeReportButton').count(),1);
  assert.equal(await page.locator('#marketMagicKlineReportButton').count(),1);
  if(['V9.38','V9.39','V9.40','V9.41','V9.42','V9.43','V9.45','V9.47','V9.49','V9.50','V9.51','V9.53','V9.54','V9.55','V9.56','V9.57','V9.58','V9.59','V9.60','V9.61','V9.62','V9.63','V9.64','V9.65','V9.66'].includes(require('../../version-v50.js').displayCode)){
   const volume=page.locator('#uxKpiVolumeCard');
   await volume.waitFor({timeout:20000});
   if(history.closeDate==='2026-12-04'){
    await page.waitForFunction(()=>document.getElementById('uxKpiVolumeCard')?.innerText.includes('107.74'));
    assert.match(await volume.innerText(),/107[.]74[\s\S]*6[.]48[\s\S]*0[.]96/);
   }
   assert.equal(await page.locator('[data-risk-nav="mobile"]').isVisible(),true);
   assert.equal(await page.locator('[data-risk-nav="shortcut"]').getAttribute('href'),origin+'/risk-outlook.html');
   const riskPage=await page.context().newPage();
   await riskPage.clock.setFixedTime(new Date(history.closeDate+'T22:00:00+08:00'));
   const requests=[];
   await riskPage.route('**/*',route=>{const url=route.request().url();requests.push(url);return url.startsWith(origin)?route.continue():route.abort();});
   await riskPage.goto(origin+'/risk-outlook.html',{waitUntil:'domcontentloaded'});
   await riskPage.locator('.risk938-chart[data-session-count="32"]').waitFor({timeout:20000});
   assert.match(await riskPage.locator('.risk938-date').innerText(),new RegExp(history.closeDate));
   for(const layer of ['bands','thresholds','signals']){
    const toggle=riskPage.locator('input[name='+layer+']'),visual=riskPage.locator('svg [data-layer='+layer+']');
    await toggle.setChecked(false);assert.equal(await visual.count(),0);
    await toggle.setChecked(true);assert.ok(await visual.count()>0);
   }
   assert.ok(requests.every(x=>x.startsWith(origin)));
   assert.ok(await riskPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await riskPage.close();
  }else{
  const risk=page.locator('#market-risk-v934');
  await risk.locator('summary').click();
  await risk.locator('dl').waitFor({timeout:20000});
  if(history.closeDate==='2026-12-03'){
    const text=await risk.innerText();
    assert.match(text,/64[.]4%/);assert.match(text,/44,817[.]15/);
    assert.match(text,/非官方鎖停/);assert.match(text,/588[.]34 億元/);
    assert.match(text,/1613 漲／244 跌/);
  }
  }
  await page.evaluate(()=>globalThis.ShitouWorkspaceV831?.select('filters','daytrade'));
  const second=page.locator('.postclose-rank933[data-strategy="2"]');
  await second.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelector('.postclose-rank933[data-strategy="2"]')?.dataset.state);
  assert.match(await second.innerText(),/已核驗|完整榜單尚未核驗|資料不足/);
  assert.equal(await page.locator('#dayTradeScanButton').count(),1);
  if(['V9.40','V9.41','V9.42','V9.43','V9.45'].includes(require('../../version-v50.js').displayCode)&&history.closeDate==='2026-12-04'){
   for(const [strategy,filter,skipped,candidates,refresh] of [[1,'momentum',6,0,'momentumScanButtonRefresh'],[3,'strong',12,7,'strongStockRefresh']]){
    await page.evaluate(filter=>globalThis.ShitouWorkspaceV831.select('filters',filter),filter);
    const selector='.postclose-rank933[data-strategy="'+strategy+'"]';
    const panel=page.locator(selector);await panel.scrollIntoViewIfNeeded();
    await page.waitForFunction(selector=>document.querySelector(selector)?.dataset.state==='partial-verified',selector);
    assert.match(await panel.innerText(),new RegExp('略過 '+skipped+' 檔資料未齊'));
    await page.locator('#'+refresh).waitFor();
    assert.equal(await panel.locator('ol.postclose-candidates933 > li').count(),candidates);
    assert.match(await panel.locator('.selection-funnel940 ol').innerText(),/1,949 檔/);
    if(candidates){
     await panel.locator(':scope > details:not(.selection-funnel940) > summary').click();
     const card=panel.locator('ol.postclose-candidates933 > li').first();
     await card.locator('summary').click();
     const link=card.getByRole('link',{name:/查看.*個股詳情/});
     await link.waitFor();
     assert.match(await link.getAttribute('href'),/\?stock=\d{4}/);
    }else assert.match(await panel.innerText(),/不代表全市場沒有符合標的/);
   }
  }
  console.log('390px: dated market summary, six strategy panels, original report and scan controls');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
