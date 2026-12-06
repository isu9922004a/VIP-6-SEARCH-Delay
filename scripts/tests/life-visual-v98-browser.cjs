'use strict';
const openStockTools=require('./open-stock-tools-v939.cjs');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),out=path.resolve(process.argv[2]||'/tmp/v98-life');
fs.mkdirSync(out,{recursive:true});
const png=b=>{assert.equal(b.subarray(1,4).toString(),'PNG');assert.equal(b.readUInt32BE(16),1284);assert.equal(b.readUInt32BE(20),2778);assert.ok(b.length>15000);};
(async()=>{
 const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'),f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));if(!f.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}fs.readFile(f,(e,b)=>{if(e){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',/\.m?js$/.test(f)?'application/javascript':f.endsWith('.json')?'application/json':f.endsWith('.css')?'text/css':f.endsWith('.html')?'text/html':'application/octet-stream');res.end(b);});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=process.env.V98_LIVE_ORIGIN||'http://127.0.0.1:'+server.address().port+'/';
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:428,height:926},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(origin).origin?r.continue():r.abort());
  await page.goto(origin+'index.html',{waitUntil:'load'});
  assert.equal(await page.evaluate(()=>ShitouReleaseV50.displayCode),require('../../version-v50.js').displayCode);
  // V9.30 uses the standalone V9.13/V9.15 renderer entry; retain the historical V9.8 module contract separately.
  assert.equal(require('../../life-line-visual-v98.js').RELEASE,'V9.8');
  const date=await page.evaluate(async()=>{
   const r=await fetch('./data/research/manifest.json',{cache:'no-store'});
   if(!r.ok)throw Error('正式研究清單未發布：HTTP '+r.status);
   const m=await r.json();
   for(const code of ['6925','8099','2330'])if(m.stocks?.[code]?.path!==m.date+'/'+code+'.json')throw Error('正式行情清單缺少 '+code);
   return m.date;
  });
  for(const code of ['6925','8099','2330']){
   const source=await page.evaluate(async({code,date})=>{
    const response=await fetch('./data/research/'+date+'/'+code+'.json',{cache:'no-store'});
    if(!response.ok||!response.headers.get('content-type')?.includes('json'))throw Error('完成日研究檔缺漏 '+code+'：HTTP '+response.status);
    const raw=await response.json(),bars=raw.dailySeries;
    if(raw.stock!==code||raw.closeDate!==date||raw.isComplete!==true||!Array.isArray(bars)||bars.at(-1)?.date!==date)throw Error('完成日與個股行情未核驗 '+code);
    ShitouWorkspaceV831.select('stock');ShitouResearchIntegration.clearStockQuery();
    globalThis.shitouGetLastReportV82=()=>raw;document.getElementById('stockInput').value=code;
    ShitouResearchIntegration.captureStockQuery(raw);ShitouResearchIntegration.mountStock(raw);
    document.getElementById('result').style.display='block';ShitouWorkspaceV831.renderSummary();
    return {close:raw.close,lastVolume:bars.at(-1)?.volume,bars:bars.length,ma5:bars.slice(-5).reduce((sum,b)=>sum+b.close,0)/5};
   },{code,date});
   await openStockTools(page);
   await page.locator('#stockLifeReportButton').click();
   await page.waitForFunction(()=>document.getElementById('imagePreviewModal').classList.contains('show')&&document.getElementById('life94Status')?.textContent.includes('備妥'));
   const a=await page.evaluate(()=>{const pages=ShitouLifeViewer94.getState().pages;return {life:pages.slice(0,3).map(p=>JSON.parse(p.dataset.life98Audit)),magic:JSON.parse(pages[3].dataset.heikinAshiAudit),total:pages.length,technical:pages[4]?.dataset?.v936StructureAudit?JSON.parse(pages[4].dataset.v936StructureAudit):null};});
   assert.equal(a.total,a.technical?5:4);if(a.technical){assert.equal(a.technical.asOf,date);assert.equal(a.technical.units,'元');assert.equal(a.technical.originalK3,Number.isFinite(a.life[0].model.line)?a.life[0].model.line:null);}assert.equal(a.magic.version,'HEIKIN_ASHI_LIFE_V921');assert.equal(a.magic.page,4);assert.equal(a.magic.affectsEligibility,false);assert.equal(a.magic.affectsRanking,false);
   const life=a.life;assert.equal(life[0].version,'LIFE_VISUAL_IPHONE_V913');
   assert.ok(life.length===3,'V9.16 adds an explanation page to the original two');assert.equal(life[2].explanationStatus,'VERIFIED_FROM_CORE');assert.equal(life[0].model.code,code);assert.equal(life[0].model.date,date);assert.equal(life[0].chartBars,30);assert.equal(life[0].model.close,source.close);assert.ok(Math.abs(life[0].model.ma[5]-source.ma5)<1e-8);
   const p=await page.evaluate(async()=>{const c=ShitouLifeViewer94.getState().pages[0].renderExportRegion();const png=c.toDataURL('image/png');c.width=c.height=1;return png;});
   const data=Buffer.from(p.split(',')[1],'base64');png(data);fs.writeFileSync(path.join(out,code+'-V98-P01.png'),data);
   if(source.bars>=89)assert.equal(life[0].model.chartMa60Available,30,'官方完成日K足夠時應畫滿 30 個 MA60 點');
   if(life[0].model.volume.verified)assert.equal(life[0].model.volume.last,source.lastVolume,'成交股數只能取同一完成日來源');
   await page.locator('#life94Next').click();await page.waitForFunction(()=>document.getElementById('life94Status')?.textContent.includes('備妥')&&ShitouLifeViewer94.getState().index===1);
   const p2=await page.evaluate(()=>ShitouLifeViewer94.getState().pages[1].renderExportRegion().toDataURL('image/png'));const b2=Buffer.from(p2.split(',')[1],'base64');png(b2);if(code==='6925')fs.writeFileSync(path.join(out,code+'-V98-P02.png'),b2);const p3=await page.evaluate(()=>ShitouLifeViewer94.getState().pages[2].renderExportRegion().toDataURL('image/png'));const b3=Buffer.from(p3.split(',')[1],'base64');png(b3);if(code==='6925')fs.writeFileSync(path.join(out,code+'-V916-P03.png'),b3);
   await page.evaluate(()=>closeInfographicPreviewV3328());
  }
  await page.setViewportSize({width:428,height:926});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  fs.writeFileSync(path.join(out,'v98-results.json'),JSON.stringify({status:'PASS',codes:['6925','8099','2330'],pages:'four original pages with audited V9.36 appendix when available',size:[1284,2778],errors},null,2));
  assert.deepEqual(errors,[]);
  console.log('V98_LIFE_BROWSER_PASS 6925 8099 2330 legacy pages and optional V9.36 appendix, 1284x2778 PNG');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
