'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..');
const strategies=[
 ['momentum','momentumScanButton','momentumScanButtonRefresh'],
 ['daytrade','dayTradeScanButton','nextDayRefresh'],
 ['strong','strongStockScanButton','strongStockRefresh'],
 ['mainforce','mainForceLifelineRun','cost97Refresh'],
 ['lowbase','lowBaseRun','lowBaseRefresh'],
 ['macdplus','macdPlusScanButton','macdPlusRefresh']
];
async function verifyNextDayCache(browser,origin){
 const release=JSON.parse(await fs.readFile(path.join(root,'data/nextday-daytrade/latest.json'),'utf8'));
 const context=await browser.newContext({viewport:{width:428,height:926},deviceScaleFactor:3});
 async function open(){
  const page=await context.newPage();
  const counts={archive:0};
  page.on('request',r=>{if(new URL(r.url()).pathname==='/'+release.path)counts.archive++;});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.clock.setFixedTime(new Date(release.date+'T11:00:00Z'));
  await page.goto(origin,{waitUntil:'load',timeout:60000});
  await page.evaluate(()=>ShitouWorkspaceV831.select('filters','daytrade'));
  return {page,counts};
 }
 async function run(page,button){
  await page.locator('#'+button).click();
  await page.waitForFunction(date=>{
   const b=document.getElementById('dayTradeScanButton');
   const meta=document.getElementById('dayTradeMeta');
   return !b.disabled && meta.textContent.includes(date) && meta.textContent.includes('nextday-daytrade-v1') &&
    getComputedStyle(document.getElementById('dayTradeResult')).display!=='none';
  },release.date,{timeout:120000});
  assert.equal(await page.locator('#dayTradeError').innerText(),'');
  const result=await Promise.all(['dayTradeMeta','dayTradeAudit','dayTradeList'].map(id=>page.locator('#'+id).innerText()));
  assert.ok(result[0].includes('未核驗 0'),'Only a verified complete receipt may be cached');
  return result;
 }
 try{
  const first=await open();
  const original=await run(first.page,'dayTradeScanButton');
  assert.equal(first.counts.archive,1,'cold scan reads the actual signed archive');
  await first.page.close();
  const reopened=await open();
  try{
   assert.deepEqual(await run(reopened.page,'dayTradeScanButton'),original);
   assert.equal(reopened.counts.archive,0,'reopened page must use IndexedDB, not fetch the receipt again');
   assert.deepEqual(await run(reopened.page,'nextDayRefresh'),original);
   assert.equal(reopened.counts.archive,1,'forced recheck reads the actual archive again');
   console.log('PASS official next-day browser cache close/reopen and forced recheck '+release.date);
  }finally{await reopened.page.close();}
 }finally{await context.close();}
}
// A finished partial official archive is cacheable, but must never be
// represented as a successful complete native scan.
async function verifyPartialPublishedRanks(browser,origin){
 const date=JSON.parse(await fs.readFile(path.join(root,'data/market/latest.json'),'utf8')).tradeDateIso;
 const prefix='data/web-strategy-ranks/'+date+'/';
 const context=await browser.newContext({viewport:{width:428,height:926},deviceScaleFactor:3});
 const {webStrategyRowText}=await import('../../web-strategy-rank-archive-v932.mjs');
 async function open(strategy,filter,expected){
  const page=await context.newPage(),counts={rank:0,manifest:0};
  const archivePath='/'+prefix+'strategy-'+strategy+'.json',manifestPath='/'+prefix+'manifest.json';
  page.on('request',r=>{const pathname=new URL(r.url()).pathname;if(pathname===archivePath)counts.rank++;if(pathname===manifestPath)counts.manifest++;});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.clock.setFixedTime(new Date(date+'T11:00:00Z'));
  await page.goto(origin,{waitUntil:'load',timeout:60000});
  await page.evaluate(key=>ShitouWorkspaceV831.select('filters',key),filter);
  const panel=page.locator('#officialStrategyRank'+strategy);
  await panel.locator('summary').click();
  const label=date+'｜已查 '+expected.scanned+'／'+expected.planned+'｜正式候選 '+expected.formal+' 檔｜資料不足 '+expected.unavailable+' 檔｜'+(expected.complete?'完整市場核驗':'部分市場核驗');
  await panel.locator('div.ui-help-content > p').first().waitFor({state:'visible',timeout:30000});
  assert.ok((await panel.locator('div.ui-help-content > p').first().innerText()).startsWith(label));
  assert.deepEqual(await panel.locator('ol li').allTextContents(),[...expected.rows,...expected.observations].map(row=>webStrategyRowText(row,strategy)));
  assert.equal(await panel.getByRole('button',{name:'榜單圖片與分享'}).isEnabled(),true);
  if(!expected.complete)assert.ok(!(await panel.innerText()).includes('本日無符合條件股票。'));
  return {page,panel,counts,label};
 }
 try{
  for(const [strategy,filter] of [[1,'momentum'],[3,'strong']]){
   const expected=JSON.parse(await fs.readFile(path.join(root,prefix+'strategy-'+strategy+'.json'),'utf8'));
   assert.equal(expected.auditMode,'production');
   assert.equal(expected.date,date);
   const first=await open(strategy,filter,expected);
   try{
    assert.equal(first.counts.rank,1);
    assert.equal(first.counts.manifest,1);
    // Wait for the actual persisted record, not just the earlier UI render.
    await first.page.waitForFunction(async strategy=>{
     const db=await new Promise((resolve,reject)=>{const request=indexedDB.open('shito-strategy-scan-v932',1);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
     try{
      const keys=await new Promise((resolve,reject)=>{const request=db.transaction('scans').objectStore('scans').getAllKeys();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
      return keys.some(key=>typeof key==='string'&&key.startsWith('shito:strategy-scan:v1:')&&JSON.parse(key.slice('shito:strategy-scan:v1:'.length)).strategy===strategy&&JSON.parse(key.slice('shito:strategy-scan:v1:'.length)).scope==='published-archive');
     }finally{db.close();}
    },strategy,{timeout:15000});
   }finally{await first.page.close();}
   const reopened=await open(strategy,filter,expected);
   try{
    assert.equal(reopened.counts.manifest,1,'same-day receipt must be checked again');
    assert.equal(reopened.counts.rank,0,'published rows must restore from verified IndexedDB bytes');
    assert.equal(await reopened.panel.locator('div.ui-help-content > p').first().innerText(),reopened.label+'｜已核對同日快取');
    console.log('PASS published archive cache '+filter+' '+date+' unavailable='+expected.unavailable+' complete='+expected.complete);
   }finally{await reopened.page.close();}
  }
 }finally{await context.close();}
}
async function verifyOfficialCache(browser,origin){
 const date=JSON.parse(await fs.readFile(path.join(root,'data/market/latest.json'),'utf8')).tradeDateIso;
 const context=await browser.newContext({viewport:{width:428,height:926},deviceScaleFactor:3});
 const checks=[
  {filter:'mainforce',run:'mainForceLifelineRun',force:'cost97Refresh',status:'cost97Status',result:'cost97Results',fresh:'掃描完成',usesHistory:true},
  {filter:'macdplus',run:'macdPlusScanButton',force:'macdPlusRefresh',status:'macdPlusProgressText',result:'macdPlusResult',fresh:'新版完整核驗完成',usesHistory:false},
  {filter:'lowbase',run:'lowBaseRun',force:'lowBaseRefresh',status:'lowBaseMessage',result:'lowBaseResult',fresh:'本輪完成',usesHistory:true}
 ];
 async function open(filter){
  const page=await context.newPage();
  const counts={history:0};
  page.on('request',r=>{if(/\/data\/research\/\d{4}-\d{2}-\d{2}\/\d{4,6}\.json$/.test(new URL(r.url()).pathname))counts.history++;});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.clock.setFixedTime(new Date(date+'T11:00:00Z'));
  await page.goto(origin,{waitUntil:'load',timeout:60000});
  await page.evaluate(key=>ShitouWorkspaceV831.select('filters',key),filter);
  return {page,counts};
 }
 async function scan(page,check,control,expected){
  await page.locator('#'+control).click();
  await page.waitForFunction(({id,expected})=>document.getElementById(id)?.textContent.includes(expected),{id:check.status,expected},{timeout:120000});
  return await page.locator('#'+check.result).innerText();
 }
 try{
  for(const check of checks){
   const first=await open(check.filter);
   const original=await scan(first.page,check,check.run,check.fresh);
   assert.ok(original.trim(),check.filter+' produced an empty results UI');
   if(check.usesHistory)assert.ok(first.counts.history>0,'first scan must read archived histories');
   await first.page.close();
   const reopened=await open(check.filter);
   try{
    assert.equal(await scan(reopened.page,check,check.run,'已讀取 '+date+' 同日'),original);
    assert.equal(reopened.counts.history,0,'cached results should restore without scanning histories');
    assert.equal(await scan(reopened.page,check,check.force,check.fresh),original);
    if(check.usesHistory)assert.ok(reopened.counts.history>0,'forced scan must read histories again');
    console.log('PASS official browser cache close/reopen and forced rescan '+check.filter+' '+date);
   }finally{await reopened.page.close();}
  }
 }finally{await context.close();}
}
async function main(){
 const {build}=require('../build-frontend-v924.cjs');
 const staged=build(await fs.readFile(path.join(root,'index.html'),'utf8'));
 const assets=new Map([['index.html',staged.html],...staged.files.map(x=>[x.name,x.content])]);
 const server=http.createServer(async(req,res)=>{
  try{
   const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/, '')||'index.html';
   const file=path.resolve(root,name);
   if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
   const bytes=assets.has(name)?assets.get(name):await fs.readFile(file);
   const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'};
   res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream'});res.end(bytes);
  }catch(_){res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome'});
  const origin='http://127.0.0.1:'+server.address().port;
  for(const viewport of [{width:428,height:926},{width:1440,height:900}]){
   const page=await browser.newPage({viewport,deviceScaleFactor:viewport.width===428?3:1});
   try{
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'load',timeout:60000});
    assert.deepEqual(await page.evaluate(()=>[API_BASE_URL,MARKET_API_BASE_URL]),[
     'https://shitou-stock-analysis-v932.d318426.workers.dev','https://shitou-market-analysis-v932.d318426.workers.dev'
    ],'Pages replay must select the Pages-compatible Worker pair');
    for(const [filter,run,refresh] of strategies){
     await page.evaluate(key=>ShitouWorkspaceV831.select('filters',key),filter);
     const button=page.locator('#'+run),force=page.locator('#'+refresh);
     await button.waitFor({state:'visible',timeout:15000});
     await force.waitFor({state:'visible',timeout:15000});
     assert.equal(await button.count(),1,run);
     assert.equal(await force.count(),1,refresh);
     assert.equal(await button.isEnabled(),true,run);
     assert.equal(await force.isEnabled(),true,refresh);
     assert.match(await force.textContent(),filter==='daytrade'?/重新核對/:/強制重掃/);
     assert.equal(await page.evaluate(()=>document.body.dataset.workspaceFilterV831),filter);
     for(const [other,otherRun] of strategies)if(other!==filter)assert.equal(await page.locator('#'+otherRun).isVisible(),false,otherRun+' visible in '+filter);
     console.log('PASS current scanner controls '+viewport.width+' '+filter);
    }
   }finally{await page.close();}
  }
  await verifyNextDayCache(browser,origin);
  await verifyOfficialCache(browser,origin);
  await verifyPartialPublishedRanks(browser,origin);
 }finally{try{await browser?.close();}finally{server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
