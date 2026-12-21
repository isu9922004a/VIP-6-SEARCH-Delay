'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const {stampRelease}=require('../build-frontend-v924.cjs');
const root=path.resolve(__dirname,'../..');
const inputs=['data/market/latest.json','data/research/manifest.json','data/index/TAIEX.json','data/main-force-lifeline/latest.json'];
const fixt=process.env.MAIN_FORCE_QUICK_FIXTURE;
const rank=JSON.parse(fs.readFileSync(path.join(fixt||root,inputs[3]),'utf8'));
const {makeLiquidityFixture}=require('../fixtures/liquidity-v957-ui.cjs');
const market=JSON.parse(fs.readFileSync(path.join(fixt||root,inputs[0]),'utf8'));
const liquidityFixture=makeLiquidityFixture(market,fs.readFileSync(path.join(fixt||root,inputs[1]),'utf8'));

const mime={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html'};
const server=http.createServer((req,res)=>{
 const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1)||'index.html';
 if(rel==='data/strategy-liquidity/latest.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(liquidityFixture));}
 const from=fixt&&inputs.includes(rel)?fixt:root,file=path.resolve(from,rel);
 if(!file.startsWith(path.resolve(from)+path.sep)){res.writeHead(403);return res.end();}
 fs.readFile(file,(e,b)=>{
  if(e){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  res.end(rel==='index.html'?stampRelease(b.toString()):b);
 });
});
(async()=>{let browser;
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),errors=[],seen=[];
  await page.clock.setFixedTime(new Date(rank.date+'T10:00:00Z'));
  const origin='http://127.0.0.1:'+server.address().port;

  let mode='official',quickReads=0,oldScanReads=0,researchReads=0;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname.endsWith('/data/main-force-lifeline/latest.json')&&route.request().frame()===page.mainFrame()){
    quickReads++;
    if(mode==='stale')return route.fulfill({json:{...rank,date:'1999-01-01'}});
   }
   if(url.pathname.endsWith('/lifeline-liquidity-v97.json')&&route.request().frame()===page.mainFrame())oldScanReads++;
   if(/\/data\/research\//.test(url.pathname)&&!url.pathname.endsWith('/manifest.json')){researchReads++;return route.abort();}
   return route.continue();
  });
  await page.goto(origin+'/',{waitUntil:'load'});
  await page.evaluate(()=>ShitouWorkspaceV831.select('filters','mainforce'));
  const run=page.locator('#mainForceLifelineRun'),force=page.locator('#cost97Refresh'),panel=page.locator('#cost97Results [data-main-force-quick]');
  const t=Date.now();await run.click();await panel.waitFor({timeout:10000});const elapsedMs=Date.now()-t;
  const {filterNativeRankLiquidity}=await import('../../strategy-liquidity-v957.mjs');const admitted=filterNativeRankLiquidity(rank,liquidityFixture);
 const state=await panel.innerText();
  assert.equal(await panel.getAttribute('data-main-force-quick'),admitted.complete?'full':'partial');
  assert.match(state,admitted.complete?/完整市場已核驗/:/非完整市場排名/);
  assert.ok((await page.locator('#cost971Date').innerText()).includes(rank.date));
  assert.equal(researchReads,0);assert.equal(oldScanReads,0);assert.equal(await force.isEnabled(),true);
  if(admitted.candidates.length)assert.equal(new URL(await panel.locator('a').first().getAttribute('href')).searchParams.get('stock'),admitted.candidates[0].code);
  // Block legacy inputs to confirm the actual legacy route is entered without testing a duplicate full scan.
  await page.route('**/lifeline-liquidity-v97.json',async route=>{
   if(route.request().frame()===page.mainFrame())oldScanReads++;
   await route.abort();
  });
  const stop=page.locator('#cost97Stop');
  mode='stale';const old1=page.waitForRequest('**/lifeline-liquidity-v97.json');await run.click();await old1;await stop.click();await page.waitForFunction(()=>!document.querySelector('#mainForceLifelineRun').disabled);
  assert.equal(await panel.count(),0);assert.ok(oldScanReads>0);
  const prior={quick:quickReads,old:oldScanReads};
  const old2=page.waitForRequest('**/lifeline-liquidity-v97.json');await force.click();await old2;await stop.click();await page.waitForFunction(()=>!document.querySelector('#mainForceLifelineRun').disabled);
  assert.equal(quickReads,prior.quick);assert.ok(oldScanReads>prior.old);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',elapsedMs,date:rank.date,total:rank.total,unavailable:rank.unavailable,candidates:rank.formal,deepReads:researchReads,staleAndForceFallback:true}));
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
