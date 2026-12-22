'use strict';
const {chromium}=require('playwright-core');
const {readFileSync,existsSync,statSync}=require('node:fs');
const path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const staged=require('../build-frontend-v924.cjs').build(readFileSync(path.join(root,'index.html'),'utf8'),{deferFuture:true});
const assets=new Map(staged.files.map(x=>[x.name,x.content]));
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml'};
const base=process.env.V943_SITE||'https://quant-dashboard-v943.test/';
const currentRelease=require('../../version-v50.js').displayCode;
const scheduledDate=require('../../data/market/latest.json').tradeDateIso;
const targets=['index.html','market-outlook.html','risk-outlook.html','etf-holdings.html','ai-screen-v942.html'];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
 try {
 for(const width of [390,1440]) {
  const page=await browser.newPage({viewport:{width,height:900},isMobile:width<600,hasTouch:width<600});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  if(!process.env.V943_SITE){
   await page.clock.setFixedTime(new Date(scheduledDate+'T12:20:00Z'));
   await page.route('**/*',async request=>{
    const url=new URL(request.request().url());
    if(url.origin!==new URL(base).origin)return request.abort();
    const name=url.pathname.slice(1)||'index.html', local=path.resolve(root,name);
    let body=name==='index.html'?staged.html:assets.get(name);
    if(body===undefined){
     if(!local.startsWith(root+path.sep)||!existsSync(local)||!statSync(local).isFile())return request.fulfill({status:404,body:''});
     body=readFileSync(local);
    }
    return request.fulfill({body,contentType:mime[path.extname(name)]||'application/octet-stream'});
   });
  }
  await page.addInitScript(()=>localStorage.setItem('shitou-agent-legacy-view-v943','mario'));
  for(const file of targets){
   await page.goto(new URL(file+'?verify=943',base).href,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.documentElement.hasAttribute('data-quant943')&&getComputedStyle(document.body).backgroundColor==='rgb(241, 245, 250)');
   const toggle=page.getByRole('button',{name:'切換夜間模式',exact:true});
   await toggle.click();
   await page.waitForFunction(()=>getComputedStyle(document.body).backgroundColor==='rgb(11, 17, 30)');
   if(file==='index.html'){
    await page.reload({waitUntil:'domcontentloaded'});
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.siteTheme),'original');
   }
   await page.getByRole('button',{name:'切換日間模式',exact:true}).click();
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.siteTheme),'light');
   assert.equal(await page.locator('.mario-world-decoration').count(),0);
   assert.ok((await page.title()).includes(currentRelease),file+' title should show '+currentRelease);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),file+' horizontal overflow '+width);
   if(file==='index.html'){
    await page.locator('[data-mdock="strategies"]').click();
    const nHook=page.locator('#mobileStrategySheetV90 a[href="./n-hook-ma10.html"]');
    await nHook.waitFor();
    assert.equal(await nHook.count(),1);
    assert.ok((await nHook.boundingBox()).height>=44,'10th strategy should have a 44 px touch target');
    assert.ok(await nHook.isVisible(),'10th strategy entry should be visible inside strategy sheet');
    for(const tab of ['squeeze','flag','perf'])assert.ok(await page.locator('#mobileStrategySheetV90 a[href="./quant-strategies.html?tab='+tab+'"]').isVisible(),tab);
    await page.keyboard.press('Escape');
    await page.locator('.quant-disclosures > summary').click();
    assert.match(await page.locator('.quant-disclosures').innerText(),/尚無可驗證/);
    assert.ok(await page.locator('#stockInput').count());
    assert.ok(await page.locator('#marioThemeToggle').count());
    await page.waitForFunction(()=>globalThis.ShitouStockJumpV940&&document.querySelector("[data-ai-screen-nav]")&&document.querySelector("[data-etf-holdings-nav]"));
    assert.ok(await page.evaluate(()=>Boolean(window.ShitouSelectionEvidenceV1 && window.ShitouSelectionDataV2 && window.ShitouSelectionDecisionV2)));
    if(width===390){
     await page.waitForFunction(()=>document.querySelectorAll('#mobileBottomDockV90 > *').length===7);
     const dock=page.locator('#mobileBottomDockV90');
     const rects=await dock.locator(':scope > *').evaluateAll(items=>items
      .map(el=>({label:el.querySelector('span').textContent,...el.getBoundingClientRect().toJSON()}))
      .sort((a,b)=>a.top-b.top||a.left-b.left));
     assert.deepEqual(rects.map(r=>r.label),['大盤','個股','籌碼','策略','ETF 持股','AI 篩選','情緒波動']);
     assert.ok(rects.every(r=>r.width>=44 && r.height>=44),'comfortable touch targets');
     assert.ok(rects.slice(0,4).every(r=>r.top===rects[0].top));
     assert.ok(rects.slice(4).every((r,i)=>r.top===rects[4].top && r.top>=rects[0].bottom && r.left===rects[i].left));
     assert.ok(await page.evaluate(()=>parseFloat(getComputedStyle(document.body).paddingBottom)>=document.querySelector('#mobileBottomDockV90').offsetHeight),'content clears both rows');
     await dock.locator('[data-mdock=stock]').tap();
     await page.locator('#stockInput').fill('2379');
     await page.locator('#clearInputButton').tap();
     assert.equal(await page.locator('#stockInput').inputValue(),'');
     const menu=dock.locator('[data-mdock=strategies]');
     await menu.tap();
     assert.equal(await menu.getAttribute('aria-expanded'),'true');
     await page.keyboard.press('Escape');
     assert.equal(await menu.getAttribute('aria-expanded'),'false');
     await page.setViewportSize({width:760,height:350});
     await menu.tap();
     await page.locator('[data-msheet-filter=custom-tangled-ma]').tap();
     assert.equal(await page.evaluate(()=>document.body.dataset.workspaceFilterV831),'custom-tangled-ma');
     await page.setViewportSize({width,height:900});
     await dock.locator('[data-mdock=market]').tap();
    }
    assert.equal(await page.evaluate(()=>ShitouMarioTheme.canvasActive(document.createElement('canvas'))),false);
    await page.evaluate(()=>{ShitouMarioTheme.apply('original');globalThis.canvasInDark=ShitouMarioTheme.canvasActive(document.createElement('canvas'));ShitouMarioTheme.apply('light');});
    assert.equal(await page.evaluate(()=>globalThis.canvasInDark),false,'dark web switch must not recolor canvas');
   }else if(file==='market-outlook.html'){
    for(const id of ['marketSimpleAnalysisButton','marketSimpleAnalysisWatermarkButton','market-refresh'])assert.ok(await page.locator('#'+id).count(),id);
   }else if(file==='risk-outlook.html'){
    await page.locator('.risk938-chart').waitFor();
    const checks=page.locator('.risk938-chart input[type=checkbox]');
    assert.equal(await checks.count(),3);
    const current=await checks.first().isChecked();
    await checks.first().setChecked(!current);
    assert.notEqual(await checks.first().isChecked(),current);
   }else if(file==='etf-holdings.html'){
    await page.waitForFunction(()=>document.querySelector('#etf-fund option[value="00406A"]'));
    const select=page.locator('#etf-fund');
    await select.selectOption('00406A');
    assert.equal(await select.inputValue(),'00406A');
   }else if(file==='ai-screen-v942.html'){
    await page.locator('#ai-query').click();
    await page.locator('#ai-funnel li').first().waitFor();
    assert.equal(await page.locator('#ai-funnel li').count(),4);
   }
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('QUANT_V943_PASS',width,targets.length);
 }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
