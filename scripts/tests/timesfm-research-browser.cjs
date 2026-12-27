'use strict';
// Actual staged website entry points; test the optional panel against real published artifacts.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),dataRoot=process.env.TIMESFM_DATA_ROOT||root,extras=process.env.TIMESFM_EXTRA_DATA_ROOT||dataRoot,modelRoot=process.env.TIMESFM_MODEL_ROOT||path.join(dataRoot,'data/timesfm');
const origin='https://timesfm.test',types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const manifest=read(path.join(dataRoot,'data/research/manifest.json'));
const stage=require('../build-frontend-v924.cjs').build(fs.readFileSync(path.join(root,'index.html'),'utf8'),{deferFuture:true});
assert.match(stage.html,/kronos-future-report-v1.js\?v=V8.8-NATIVE4-TIMESFM/);
const generated=new Map(stage.files.map(x=>['/'+x.name,x.content]));
const cases=[['stock','5388',390,true],['stock','2385',1440,true],['stock','2330',390,false],['market','TAIEX',390,true],['market','TAIEX',1440,true]];
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});try{
 for(const[kind,code,width,expectedReady]of cases){
  const receiptPath=path.join(modelRoot,'receipts',code+'.json'),receipt=fs.existsSync(receiptPath)?read(receiptPath):null;
  // The pinned production date is only a real-release acceptance fixture.
  // A later date may have new readiness; never fabricate an artifact for this test.
  const sameDate=receipt?.asOf===manifest.date,ready=sameDate&&receipt.state==='READY';
  if(manifest.date==='2026-12-24'&&sameDate)assert.equal(ready,expectedReady);
  const page=await browser.newPage({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.clock.setFixedTime(new Date(manifest.date+'T11:00:00Z'));
  await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();const name=u.pathname;if(name==='/'||name==='/index.html')return route.fulfill({contentType:'text/html',body:stage.html});if(generated.has(name))return route.fulfill({contentType:types[path.extname(name)],body:generated.get(name)});
   const candidates=name.startsWith('/data/timesfm/')?[path.join(modelRoot,name.slice('/data/timesfm/'.length))]:name.startsWith('/data/')?[path.join(dataRoot,name),path.join(extras,name)]:[path.join(root,name)];
   const file=candidates.find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());if(!file)return route.fulfill({status:404,body:''});return route.fulfill({contentType:types[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});});
  await page.goto(origin+(kind==='market'?'/market-outlook.html':'/'),{waitUntil:'domcontentloaded'});
  if(kind==='stock'){await page.waitForFunction(()=>globalThis.ShitouResearchIntegration&&globalThis.ShitouOfficialResearchHistory&&globalThis.ShitouWorkspaceV831,null,{timeout:30000});await page.evaluate(async({code,date,market})=>{const raw=await ShitouOfficialResearchHistory.load(code,{date,market});ShitouWorkspaceV831.select('stock');globalThis.shitouGetLastReportV82=()=>raw;document.getElementById('stockInput').value=code;ShitouResearchIntegration.captureStockQuery(raw);ShitouResearchIntegration.mountStock(raw);document.getElementById('result').style.display='block';ShitouWorkspaceV831.renderSummary();},{code,date:manifest.date,market:manifest.stocks[code].market});}
  const button=page.locator(`[data-timesfm-compare="${kind}"]`),panel=page.locator(`[data-timesfm-panel="${kind}"]`);await button.waitFor({state:'attached',timeout:30000});assert.equal(await button.count(),1);assert.equal(await panel.isVisible(),false);
  // Existing report tool group can be in a collapsible menu; open it as a user would.
  if(!(await button.isVisible())){await button.evaluate(e=>{for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});}
  await button.click({timeout:30000});await page.waitForFunction(kind=>{const e=document.querySelector(`[data-timesfm-panel="${kind}"]`);return e&&!e.hidden&&!e.textContent.includes('正在核對');},kind,{timeout:45000});
  const output=await panel.innerText();assert.match(output,/第二模型比較/);
  if(ready){assert.equal(await panel.locator('table').count(),1);assert.equal(await panel.locator('table').isVisible(),width>=600);assert.equal(await panel.locator('[data-timesfm-card]:visible').count(),width<600?4:0);if(width<600){const widths=await panel.locator('[data-timesfm-value]:visible').evaluateAll(es=>es.map(e=>({width:e.getBoundingClientRect().width,scroll:e.scrollWidth,whiteSpace:getComputedStyle(e).whiteSpace})));assert.ok(widths.every(x=>x.whiteSpace==='nowrap'&&x.scroll<=x.width+1),'fragmented mobile number');}assert.match(output,/可能範圍/);assert.match(output,/不是實際80%勝率/);const f=read(path.join(modelRoot,code==='TAIEX'?'TAIEX.json':`stocks/${code}.json`));assert.match(output,new RegExp(f.horizons[0].median.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).replace(/[.,]/g,'\\$&')));assert.match(output,f.kronos?/兩模型使用同一段/:/不判定多空一致/);const chart=panel.locator('[data-timesfm-chart]');assert.equal(await chart.count(),1);assert.equal(await chart.getAttribute('data-timesfm-chart'),f.kronos?'paired':'independent');assert.equal(await chart.locator('[data-timesfm-horizon]').count(),4);assert.equal(await chart.locator('[data-timesfm-band]').count(),1);assert.equal(await chart.locator('[data-timesfm-line=kronos]').count(),f.kronos?1:0);assert.equal(await chart.locator('[data-kronos-horizon]').count(),f.kronos?4:0);assert.match(output,/不代表中間每天結果/);}
  else{assert.equal(await panel.locator('table').count(),0);assert.equal(await panel.locator('[data-timesfm-chart]').count(),0);assert.match(output,/待核對|尚未|暫不顯示/);}
  assert.ok(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'comparison panel overflow');if(width===390)assert.ok(await panel.evaluate(e=>{const r=e.getBoundingClientRect();return r.width>=320&&r.x>=0&&r.right<=innerWidth+1;}),'mobile comparison panel too narrow or clipped');assert.equal(errors.length,0,errors.join('; '));
  if(process.env.TIMESFM_SCREENSHOTS){await panel.evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await page.screenshot({path:path.join(process.env.TIMESFM_SCREENSHOTS,`${code}-${width}.png`)});}
  await button.click();assert.equal(await panel.isVisible(),false);await page.close();console.log('TIMESFM_BROWSER',code,width,ready?'READY':'PENDING');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
