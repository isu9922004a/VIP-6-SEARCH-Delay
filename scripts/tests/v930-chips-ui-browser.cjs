'use strict';
// Exercise the actual chips module with JSON built from archived official receipts.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),dir=path.resolve(process.argv[2]||'/tmp/v930-chips-history'),data=path.join(dir,'candidate','data','chips');
const sector=JSON.parse(fs.readFileSync(path.join(data,'sector-flow.json'))),stocks=JSON.parse(fs.readFileSync(path.join(data,'stocks-latest.json'))),calendar=JSON.parse(fs.readFileSync(path.join(root,'data/market/research-calendar.json')));
const html='<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><body><main><div id="chipsQuadRail"></div><div id="chipsBubbleToolbar"></div><div id="chipsBubbleChartHost"></div><div id="chipsSectorSidebar"></div><div id="chipsSectorDetail"></div><div id="result" style="display:block"><div id="beginnerCommandCenterV46"></div></div></main><script src="/chips-flow-math-v930.js"></script><script src="/chips-sector-ui-v1.js"></script></body></html>';
const files={'/chips-flow-math-v930.js':path.join(root,'chips-flow-math-v930.js'),'/chips-sector-ui-v1.js':path.join(root,'chips-sector-ui-v1.js'),'/data/chips/sector-flow.json':path.join(data,'sector-flow.json'),'/data/chips/stocks-latest.json':path.join(data,'stocks-latest.json'),'/data/market/research-calendar.json':path.join(root,'data/market/research-calendar.json')};
(async()=>{
 const server=http.createServer((req,res)=>{const p=new URL(req.url,'http://localhost').pathname;if(p==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html);}if(!files[p]){res.writeHead(404);return res.end();}res.setHeader('Content-Type',p.endsWith('.js')?'text/javascript':'application/json');res.end(fs.readFileSync(files[p]));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{
  const results=[];
  for(const viewport of [{width:428,height:926},{width:1280,height:900}]){
   const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(e.stack));
   await page.goto(base+'/?chips-preview=1');await page.evaluate(()=>ShitouChipsUiV1.ensureSectorBoardLoaded());
   assert.ok(await page.locator('.chips-bubble-node').count()>0);assert.match(await page.locator('#chipsBubbleToolbar').innerText(),/候選研究資料.*未發布/);assert.match(await page.locator('#chipsBubbleToolbar').innerText(),/非實際成交金額/);
   await page.locator('[data-bmode="all"]').click();assert.equal(await page.locator('.chips-bubble-node').count(),sector.sectors.length);
   await page.locator('[data-side-range="5d"]').click();await page.locator('[data-mover-tab="sell"]').click();
   const code=Object.keys(stocks.stocks)[0];
   await page.evaluate(({code,date})=>ShitouChipsUiV1.renderStockChipsCard({code,closeDate:date}),{code,date:stocks.tradeDate});
   assert.match(await page.locator('#stockChipsCardV90').innerText(),new RegExp(code));assert.equal(await page.locator('.stock-chips-svg rect').count(),20);
   await page.locator('[data-sc-series="foreign"]').click();
   await page.evaluate(({code,date})=>ShitouChipsUiV1.renderStockChipsCard({code,closeDate:date}),{code,date:'2000-01-01'});
   assert.match(await page.locator('#stockChipsCardV90').innerText(),/日期不一致/);assert.equal(await page.locator('.stock-chips-svg').count(),0);
   const checks=await page.evaluate(({sector,stocks,calendar})=>{
    const v=ShitouChipsUiV1.validatePayload,fail=(fn)=>{try{fn();return false;}catch(_){return true;}};
    const bad=structuredClone(sector);bad.sectors[0].accelYiPerDay+=1;
    const badStock=structuredClone(stocks);badStock.stocks[Object.keys(badStock.stocks)[0]].s[0][1]=null;
    return [fail(()=>v(sector,'sector',calendar)),fail(()=>v({...sector,tradeDate:'2000-01-01'},'sector',calendar,true)),fail(()=>v(bad,'sector',calendar,true)),fail(()=>v(badStock,'stocks',calendar,true))];
   },{sector,stocks,calendar});
   assert.deepEqual(checks,[true,true,true,true]);assert.deepEqual(errors,[]);
   await page.screenshot({path:path.join(dir,'chips-ui-'+viewport.width+'.png'),fullPage:true});
   await page.goto(base+'/');await page.evaluate(()=>ShitouChipsUiV1.ensureSectorBoardLoaded());assert.match(await page.locator('#chipsBubbleChartHost').innerText(),/尚未發布|尚未核准發布/);assert.equal(await page.locator('.chips-bubble-node').count(),0);
   await page.goto(base+'/?chips-preview=1');await page.route('**/data/chips/sector-flow.json',r=>r.fulfill({status:404,body:''}));await page.evaluate(()=>ShitouChipsUiV1.ensureSectorBoardLoaded());assert.match(await page.locator('#chipsBubbleChartHost').innerText(),/尚未發布/);
   await page.unroute('**/data/chips/sector-flow.json');await page.locator('#chipsRetryLoad').click();await page.waitForSelector('.chips-bubble-node');
   results.push({viewport,sectorCount:sector.sectors.length,cohort:sector.completeCohortCount,stock:code,invalidPayloadsRejected:4,retry:true});
   await page.close();
  }
  fs.writeFileSync(path.join(dir,'chips-ui-results.json'),JSON.stringify({candidateHashes:Object.fromEntries(['sector-flow.json','stocks-latest.json'].map(f=>[f,require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(data,f))).digest('hex')])),scope:'isolated DOM harness using real archived candidate data; not full production site or physical device',results},null,2));
  console.log('V930_CHIPS_UI_PASS '+JSON.stringify(results));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
