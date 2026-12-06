'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),base='https://etf-holdings-v941.test';
const snapshot=require('../../data/etf-holdings/latest.json'),manifest=require('../../data/research/manifest.json');
const kind={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:width===390?844:950},isMobile:width===390,hasTouch:width===390});
  let unavailable=false;
  const requests=[],errors=[];
  page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(snapshot.asOf+'T13:30:00Z'));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.abort();
   if(unavailable&&url.pathname==='/data/etf-holdings/latest.json')return route.fulfill({status:503,body:''});
   const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:kind[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)});
  });
  await page.goto(base+'/',{waitUntil:'domcontentloaded'});
  const entry=page.locator('[data-etf-holdings-nav="'+(width===390?'mobile':'desktop')+'"]');
  await entry.waitFor({timeout:15000});
  if(width===390){
   assert.equal(await page.locator('#mobileBottomDockV90 [data-mdock]').count(),4);
   await page.locator('#mobileBottomDockV90 [data-risk-nav="mobile"]').waitFor({timeout:15000});
  }
  if(width===390)assert.ok(await page.evaluate(()=>document.getElementById('mobileBottomDockV90').scrollWidth<=innerWidth+1));
  const after=requests.length;
  await entry.click();
  await page.waitForURL(/\/etf-holdings[.]html/);
  const status=page.locator('#etf-status');
  await status.filter({hasText:'已更新 '+snapshot.updatedCount+'/'+snapshot.trackedCount+' 檔'}).waitFor();
  assert.match(await status.innerText(),new RegExp(snapshot.asOf));
  assert.equal(await page.locator('#etf-stats button').count(),4);
  assert.equal(await page.locator('#etf-results > section').count(),4);
  const disclosures=page.locator('#etf-coverage');await disclosures.locator('summary').click();
  assert.equal(await disclosures.locator('li').count(),snapshot.trackedCount);
  assert.ok(await disclosures.getByRole('link').count()>0);
  const group=page.locator('#etf-category button[data-category="passive"]');
  await group.click();assert.equal(await group.getAttribute('aria-pressed'),'true');
  const pending=snapshot.funds.find(f=>f.category==='passive'&&f.status!=='ready');
  if(pending){
   await page.locator('#etf-fund').selectOption(pending.code);
   assert.match(await status.innerText(),/已更新 0\/1 檔.*待核驗/);
   assert.equal(await page.locator('#etf-results a').count(),0);
  }
  const ready=snapshot.funds.find(f=>f.category==='passive'&&f.status==='ready'&&f.changes?.some(c=>manifest.stocks[c.code]?.ready));
  assert.ok(ready,'passive dated issuer holdings are required for this acceptance snapshot');
  await page.locator('#etf-fund').selectOption(ready.code);
  assert.match(await status.innerText(),/已更新 1\/1 檔/);
  const equity=ready.changes.find(c=>manifest.stocks[c.code]?.ready);
  const search=page.locator('#etf-search');
  await search.fill(ready.code);
  assert.ok(await page.locator('#etf-results a').count()>0);
  await search.fill(equity.code);
  await page.locator('#etf-stats button[data-kind="'+equity.kind+'"]').click();
  assert.equal(await page.locator('#etf-results > section').count(),1);
  const link=page.locator('#etf-results a[href$="?stock='+equity.code+'"]').first();
  assert.ok(await link.isVisible());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.ok(requests.slice(after).every(u=>u.startsWith(base)),'ETF route fetches only its own static site');
  if(width===390){
   await link.click();
   await page.waitForURL(u=>u.searchParams.get('stock')===equity.code);
   await page.waitForFunction(code=>String(globalThis.ShitouResearchIntegration?.getCurrentStock()?.analysis?.code)===code,equity.code,{timeout:45000});
   unavailable=true;
   await page.goto(base+'/etf-holdings.html');
   await page.locator('#etf-status').filter({hasText:'未發布或讀取失敗'}).waitFor();
   assert.equal(await page.locator('#etf-results a').count(),0);
  }
  assert.deepEqual(errors,[]);
  console.log('V941_ETF_BROWSER_PASS',width,snapshot.asOf,snapshot.updatedCount+'/'+snapshot.trackedCount,equity.code);
  await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
