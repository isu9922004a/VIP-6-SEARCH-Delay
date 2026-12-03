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
 }finally{try{await browser?.close();}finally{server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
