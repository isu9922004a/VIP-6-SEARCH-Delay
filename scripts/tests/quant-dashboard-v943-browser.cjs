'use strict';
const {chromium}=require('playwright-core');
const {readFileSync,existsSync,statSync}=require('node:fs');
const path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const staged=require('../build-frontend-v924.cjs').build(readFileSync(path.join(root,'index.html'),'utf8'),{deferFuture:true});
const assets=new Map(staged.files.map(x=>[x.name,x.content]));
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml'};
const base=process.env.V943_SITE||'https://quant-dashboard-v943.test/';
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
  for(const file of targets){
   await page.goto(new URL(file+'?verify=943',base).href,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.documentElement.hasAttribute('data-quant943')&&getComputedStyle(document.body).backgroundColor==='rgb(11, 17, 30)');
   assert.match(await page.title(),file==='market-outlook.html'?/V9\.46/:/V9\.45/,file);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),file+' horizontal overflow '+width);
   if(file==='index.html'){
    await page.locator('.quant-disclosures > summary').click();
    assert.match(await page.locator('.quant-disclosures').innerText(),/尚無可驗證/);
    assert.ok(await page.locator('#stockInput').count());
    assert.ok(await page.locator('#marioThemeToggle').count());
    await page.waitForFunction(()=>globalThis.ShitouStockJumpV940&&document.querySelector("[data-ai-screen-nav]")&&document.querySelector("[data-etf-holdings-nav]"));
    assert.equal(await page.evaluate(()=>ShitouMarioTheme.canvasActive(document.createElement('canvas'))),false);
    await page.evaluate(()=>{ShitouMarioTheme.apply('mario');globalThis.canvasInClassic=ShitouMarioTheme.canvasActive(document.createElement('canvas'));ShitouMarioTheme.apply('original');});
    assert.equal(await page.evaluate(()=>globalThis.canvasInClassic),false,'dark web switch must not recolor canvas');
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
