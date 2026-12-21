'use strict';
// Live V9.42+ market toolbar: exercise the actual public controls, not the
// optional legacy panel. Legacy six-button placement remains covered by
// kronos-future-browser.cjs using the local pinned replay.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{chromium}=require('playwright-core');
const base=(process.env.RESEARCH_BROWSER_ORIGIN||'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/').replace(/\/?$/,'/'),out=path.resolve(process.argv[2]||'/tmp/market-actions-top-live');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 const errors=[],exports=[],layoutChecks=[];
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
  page.on('pageerror',e=>errors.push(e.message));
  const visit=async name=>{
   const url=new URL(name,base);url.searchParams.set('view','mobile');url.searchParams.set('market-toolbar',Date.now());
   const response=await page.goto(url.href,{waitUntil:'load',timeout:60000});
   assert.ok(response?.ok(),name+' HTTP '+response?.status());
   await page.waitForFunction(()=>window.independentMarketState?.()?.state==='AVAILABLE',null,{timeout:60000});
   await page.evaluate(()=>document.fonts.ready);
  };
  const download=async(dialog,label,exactHeight)=>{
   await dialog.waitFor({state:'visible',timeout:60000});
   const img=dialog.locator('#imagePreviewImg, img:only-of-type').filter({visible:true});
   const dimensions=await img.evaluate(async i=>{await i.decode();return [i.naturalWidth,i.naturalHeight];});
   assert.equal(dimensions[0],1284);
   if(exactHeight)assert.equal(dimensions[1],2778);else assert.ok(dimensions[1]>=2778&&dimensions[1]<=8192,label+' safe height');
   const [d]=await Promise.all([page.waitForEvent('download',{timeout:60000}),dialog.locator('#imageDownloadLink, a[download]').click()]);
   const file=path.join(out,label+'.png');await d.saveAs(file);
   const bytes=fs.readFileSync(file);
   assert.equal(bytes.readUInt32BE(0),0x89504e47);
   assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],dimensions);
   return {label,png:true,width:dimensions[0],height:dimensions[1],sha:createHash('sha256').update(bytes).digest('hex')};
  };
  const source=async()=>page.evaluate(async()=>{
   const get=async p=>{const r=await fetch('./'+p+'?toolbar='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error(p+' HTTP '+r.status);return r.json();};
   const history=await get('data/index/TAIEX.json'),catalog=await get('data/kronos-future/manifest.json').catch(()=>null),forecast=await get('data/kronos-future/TAIEX.json').catch(()=>null);
   return {date:history.closeDate,modelDate:catalog?.asOf||null,directDate:forecast?.asOf||null,
    directFresh:!!forecast&&ShitouKronosFutureCore.isFresh(forecast),historyStale:window.ShitouMarketFreshness?.historyStatus(history).stale===true};
  });
  await visit('index.html');
  await page.locator('#mobileBottomDockV90 [data-mdock="market"]').click();
  await page.waitForFunction(()=>document.body.dataset.workspaceV831==='market');
  const native=page.locator('#marketOutlookNative section.controls'),toolbar=native.locator('section[data-market-reports-v942]'),simple=native.locator('#marketSimpleAnalysisButton');
  await toolbar.waitFor({state:'visible',timeout:30000});
  assert.equal(await native.count(),1);assert.equal(await toolbar.count(),1);
  assert.equal(await toolbar.evaluate(e=>!!e.closest('.ux-export-drawer')),false);
  const ids={wave:'waveMarketQuickButtonV942',future:'futureMarketQuickButtonV942'};
  assert.equal(await page.locator('#waveMarketCleanButton').count(),1);
  assert.equal(await page.locator('#futureMarketCleanButton').count(),1);
  assert.equal(await toolbar.locator('#'+ids.wave).innerText(),'大盤波浪分析圖片');
  assert.equal(await toolbar.locator('#'+ids.future).innerText(),'大盤未來K棒走勢預測（20交易日）');
  const data=await source();assert.ok(data.date);
  // The current simple report in the main dashboard has one normal control.
  // Its independent research page retains both normal and watermark controls.
  await simple.click();
  let simpleDialog=page.locator('#simpleMarketReportDialog[open]');
  exports.push(await download(simpleDialog,'native-simple-clean',false));
  assert.match(await simpleDialog.locator('a[download]').getAttribute('download'),new RegExp(data.date));
  await simpleDialog.getByRole('button',{name:'關閉'}).click();
  const watermark=toolbar.locator('[data-market-reports-watermark]');
  for(const kind of ['wave','future']){
   const hashes=[];
   for(const marked of [false,true]){
    await watermark.setChecked(marked);
    const control=toolbar.locator('#'+ids[kind]),box=await control.boundingBox();
    assert.ok(box&&box.height>=44&&box.width>=44,kind+' touch target');
    await control.tap();
    await page.waitForFunction(()=>document.querySelector('#imagePreviewModal')?.classList.contains('show')||
      document.querySelector('#simpleMarketReportDialog[open]')||
      !document.querySelector('#marketOutlookNative section[data-market-reports-v942] .market-report-buttons-v942')?.hasAttribute('aria-busy'),null,{timeout:90000});
    // Wait for the actual visible native preview, not the legacy button IDs.
    const standard=page.locator('#imagePreviewModal.show'),alternate=page.locator('#simpleMarketReportDialog[open]');
    const shown=await standard.isVisible()||await alternate.isVisible();
    if(!shown){
     assert.equal(kind,'future','wave report must produce a PNG');
     assert.ok(data.historyStale||data.modelDate!==data.date||data.directDate!==data.date||!data.directFresh,'fresh aligned model unexpectedly failed');
     const reason=await toolbar.locator('#'+ids.future+'Status').innerText();
     assert.match(reason,/更新|核對|同步|尚未|重新載入/);exports.push({kind,marked,blocked:true,reason,data});continue;
    }
    const dialog=await standard.isVisible()?standard:alternate;
    await page.waitForFunction(({kind,marked})=>{const a=globalThis[kind==='wave'?'ShitouWaveReport':'ShitouKronosFutureReport']?.getState()?.audit;return a?.watermarked===marked&&a?.code==='TAIEX';},{kind,marked},{timeout:30000});
    const audit=await page.evaluate(k=>globalThis[k==='wave'?'ShitouWaveReport':'ShitouKronosFutureReport'].getState()?.audit,kind);
    assert.equal(audit.date,data.date);assert.equal(audit.watermarked,marked);
    if(kind==='future'){assert.equal(audit.executionVerified,true);assert.equal(audit.model.targetDates.length,20);}
    const record=await download(dialog,'native-'+kind+(marked?'-marked':'-clean'),true);
    hashes.push(record.sha);exports.push({...record,kind,marked,date:audit.date});
    if(await standard.isVisible())await page.evaluate(()=>closeInfographicPreviewV3328());else await alternate.getByRole('button',{name:'關閉'}).click();
   }
   assert.ok(hashes.length===0||hashes.length===2,'both watermark variants share availability');
   if(hashes.length===2)assert.notEqual(hashes[0],hashes[1]);
  }
  for(const width of [360,390,428,768,1280]){
   await page.setViewportSize({width,height:844});
   const panel=await native.boundingBox();
   assert.ok(panel&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+'px overflow');
   for(const control of [simple,toolbar.locator('#'+ids.wave),toolbar.locator('#'+ids.future)]){
    const b=await control.boundingBox();
    assert.ok(b&&b.height>=44&&b.width>=44&&b.x>=panel.x-1&&b.x+b.width<=panel.x+panel.width+1,width+'px bounds');
    assert.ok(await control.evaluate(e=>e.scrollWidth<=e.clientWidth+1),width+'px text');
   }
   layoutChecks.push(width);
  }
  await page.setViewportSize({width:390,height:844});await native.scrollIntoViewIfNeeded();await native.screenshot({path:path.join(out,'market-toolbar-390.png')});
  await visit('market-outlook.html');
  const direct=await source(),simpleHashes=[];
  for(const [id,marked] of [['marketSimpleAnalysisButton',false],['marketSimpleAnalysisWatermarkButton',true]]){
   const control=page.locator('#'+id);assert.equal(await control.count(),1);await control.click();
   const dialog=page.locator('#simpleMarketReportDialog[open]');
   const record=await download(dialog,'independent-simple-'+(marked?'marked':'clean'),false);
   const filename=await dialog.locator('a[download]').getAttribute('download');
   assert.match(filename,new RegExp(direct.date));assert.ok(filename.includes(marked?'浮水印版':'無浮水印'));
   simpleHashes.push(record.sha);exports.push({...record,date:direct.date,marked});await dialog.getByRole('button',{name:'關閉'}).click();
  }
  assert.notEqual(simpleHashes[0],simpleHashes[1]);assert.deepEqual(errors,[]);
  const result={status:'PASS',source:data,layoutChecks,pngs:exports.filter(x=>x.png).length,pendingFuture:exports.filter(x=>x.blocked).length,exports,consoleErrors:errors};
  assert.ok(result.pngs>=5&&result.pngs+result.pendingFuture===7);
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(result,null,2));console.log('MARKET_TOP_LIVE_PASS '+JSON.stringify(result));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
