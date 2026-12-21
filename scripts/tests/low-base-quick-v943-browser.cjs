'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const {stampRelease}=require('../build-frontend-v924.cjs');
const root=path.resolve(__dirname,'../..');
const inputs=['data/market/latest.json','data/research/manifest.json','data/index/TAIEX.json','data/low-base-breakout/latest.json'];
const fixt=process.env.LOWBASE_FIXTURE_DIRECTORY;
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
  let mode='official',quickReads=0,oldScanReads=0;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin){if(url.searchParams.get('market')==='DEEP_SCAN')seen.push(url.href);return route.abort();}
   if(url.pathname.endsWith('/data/low-base-breakout/latest.json')&&route.request().frame()===page.mainFrame()){
    quickReads++;
    if(mode==='stale')return route.fulfill({json:{...rank,date:'1999-01-01'}});
   }
   if(url.pathname.endsWith('/data/market/research-calendar.json'))oldScanReads++;
   return route.continue();
  });
  await page.goto(origin+'/',{waitUntil:'load'});
  await page.evaluate(()=>ShitouWorkspaceV831.select('filters','lowbase'));
  const run=page.locator('#lowBaseRun'),force=page.locator('#lowBaseRefresh'),panel=page.locator('#lowBaseResult [data-low-base-quick]');
  const perf=require('node:perf_hooks').performance,t=perf.now();
  await run.click();
  await panel.waitFor();
  const elapsedMs=Math.round(perf.now()-t);
  const {filterNativeRankLiquidity}=await import('../../strategy-liquidity-v957.mjs');const admitted=filterNativeRankLiquidity(rank,liquidityFixture);
  assert.equal(await panel.getAttribute('data-low-base-quick'),admitted.complete?'full':'partial');
  assert.match(await panel.innerText(),new RegExp(rank.date));
  if(!admitted.complete)assert.match(await panel.innerText(),/非完整市場排名/);
  if(!admitted.complete&&!admitted.candidates.length)assert.match(await panel.innerText(),/不代表全市場零入選/);
  assert.equal(seen.length,0);
  assert.match(await page.locator('#lowBaseMessage').innerText(),/個股深掃請求 0/);
  assert.equal(await force.isEnabled(),true);
  await page.evaluate(()=>{window.__fallback=0;window.__fast=0;
   const original=window.ShitouStrategyExtensionsV1;window.ShitouStrategyExtensionsV1={...original,loadBundle:async opts=>{
    if(opts?.verifiedScan){window.__fast++;return original.loadBundle(opts);}
    window.__fallback++;throw Error('fallback marker');
   }};
  });
  mode='stale';
  await run.click();
  await page.waitForFunction(()=>window.__fallback===1);
  assert.equal(await panel.count(),0);
  assert.equal(await page.evaluate(()=>window.__fast),1);
  await force.click();
  await page.waitForFunction(()=>window.__fallback===2);
  assert.equal(await page.evaluate(()=>window.__fast),1);
  await page.locator('#lowBaseLimit').selectOption('100');
  await run.click();
  await page.waitForFunction(()=>window.__fallback===3);
  assert.equal(await page.evaluate(()=>window.__fast),1);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',elapsedMs,date:rank.date,total:rank.total,unavailable:rank.unavailable,complete:rank.complete,deepScanRequests:seen.length,quickReads,oldScanReads,staleForcedScopedFallback:true}));
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
