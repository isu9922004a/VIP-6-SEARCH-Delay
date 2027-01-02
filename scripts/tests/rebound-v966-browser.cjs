'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core'),{build}=require('../build-frontend-v924.cjs');
const root=path.resolve(__dirname,'../..'),base='https://rebound.test',types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'};
const manifest=require('../../data/research/manifest.json'),index=require('../../data/index/TAIEX.json');
const stage=build(fs.readFileSync(path.join(root,'index.html'),'utf8'),{deferFuture:true}),generated=new Map(stage.files.map(x=>['/'+x.name,x.content]));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
   await page.clock.setFixedTime(new Date(index.closeDate+'T11:00:00Z'));
   await page.route('**/*',async route=>{
    const u=new URL(route.request().url());if(u.origin!==base)return route.abort();
    if(u.pathname==='/'||u.pathname==='/index.html')return route.fulfill({contentType:'text/html',body:stage.html});
    if(generated.has(u.pathname))return route.fulfill({contentType:types[path.extname(u.pathname)],body:generated.get(u.pathname)});
    const f=path.resolve(root,'.'+u.pathname);
    if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404,body:''});
    return route.fulfill({contentType:types[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
   });
   await page.goto(base+'/market-outlook.html',{waitUntil:'domcontentloaded'});
   const market=page.locator('#market-rebound-v966[data-rebound-v966]');
   await market.waitFor({timeout:30000});assert.match(await market.innerText(),/真假反彈判讀｜盤後日K/);
   assert.equal(await market.getAttribute('data-rebound-v966'),(await import('../../rebound-v966.mjs')).indexRebound(index,index.closeDate).state);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'market overflow');
   if(process.env.REBOUND_SCREEN_DIR)await market.screenshot({path:process.env.REBOUND_SCREEN_DIR+'/market-'+width+'.png'});
   if(manifest.date===index.closeDate){
    await page.goto(base,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>globalThis.ShitouResearchIntegration&&globalThis.ShitouOfficialResearchHistory&&document.getElementById('stockChartHostV939'),null,{timeout:30000});
    const code='2385',raw=require('../../data/research/'+manifest.stocks[code].path);
    await page.evaluate(async({code,date,market})=>{
     const raw=await ShitouOfficialResearchHistory.load(code,{date,market});ShitouWorkspaceV831.select('stock');
     globalThis.shitouGetLastReportV82=()=>raw;document.getElementById('stockInput').value=code;
     ShitouResearchIntegration.captureStockQuery(raw);ShitouResearchIntegration.mountStock(raw);
     document.getElementById('result').style.display='block';ShitouWorkspaceV831.renderSummary();
    },{code,date:manifest.date,market:raw.market});
    const card=page.locator('#stockBreakout951 [data-rebound-v966]');await card.waitFor({timeout:30000});
    assert.match(await card.innerText(),/真假反彈判讀｜盤後日K/);assert.match(await card.innerText(),/原計畫/);
    const state=await card.getAttribute('data-rebound-v966');
    const read=p=>fs.readFileSync(path.join(root,p),'utf8'),proof={date:manifest.date,code,market:raw.market,sha256:manifest.stocks[code].sha256};
    const {verifiedPriceRelease,stockConclusion}=await import('../../price-window.mjs'),{loadLongHistory,verifiedLongHistoryRecord}=await import('../../stock-long-history-v964.mjs');
    const snapshotHash=JSON.parse(read('data/market/research-calendar.json')).sourceSnapshotHash;
    const release=await verifiedPriceRelease(read,{date:manifest.date,snapshotHash});
    const longHistory=await loadLongHistory(read,{raw,proof,snapshotHash,historyManifestHash:release?.historyManifestHash});
    const expected=(await import('../../rebound-v966.mjs')).createStockRebound(verifiedLongHistoryRecord)({raw,proof,release,longHistory,snapshotHash,view:stockConclusion(raw,proof,release)});
    assert.equal(state,expected.state);assert.match(await card.innerText(),new RegExp(expected.label.slice(3)));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'stock overflow');
    if(process.env.REBOUND_SCREEN_DIR)await card.screenshot({path:process.env.REBOUND_SCREEN_DIR+'/stock-'+width+'.png'});
    console.log('REBOUND_BROWSER',width,'index',await (await import('../../rebound-v966.mjs')).indexRebound(index,index.closeDate).state,'stock',state);
   }
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
