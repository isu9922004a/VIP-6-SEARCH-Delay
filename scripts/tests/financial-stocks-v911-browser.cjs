'use strict';
const openStockTools=require('./open-stock-tools-v939.cjs');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),out=path.resolve(process.argv[2]||'/tmp/financial-v911');
const market=JSON.parse(fs.readFileSync(path.join(root,'data/market/latest.json'))),manifest=JSON.parse(fs.readFileSync(path.join(root,'data/research/manifest.json')));
const finance=market.rows.filter(q=>String(q.industryCode)==='17');
fs.mkdirSync(out,{recursive:true});
const server=http.createServer((req,res)=>{const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(root,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 fs.readFile(file,(e,bytes)=>{res.writeHead(e?404:200,{'Content-Type':/\.m?js$/.test(file)?'application/javascript':file.endsWith('.html')?'text/html':file.endsWith('.json')?'application/json':file.endsWith('.css')?'text/css':'application/octet-stream'});res.end(e?'':bytes);});
});
(async()=>{
 assert.ok(finance.length>=20);assert.equal(manifest.date,market.tradeDateIso);
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));let browser;
 const output=[],errors=[];
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:428,height:926},isMobile:true,hasTouch:true,deviceScaleFactor:3});
  page.on('pageerror',e=>errors.push(e.message));
  const base='http://127.0.0.1:'+server.address().port+'/';
  await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
  await page.goto(base+'index.html',{waitUntil:'load'});
  await page.waitForFunction(()=>!!document.getElementById('stockLifeReportButton'));
  for(const q of finance){
   const item=manifest.stocks[q.code];assert.ok(item&&item.path,q.code);
   const raw=JSON.parse(fs.readFileSync(path.join(root,'data/research',item.path)));
   try{

    const current=await page.evaluate(raw=>{
     ShitouWorkspaceV831.select('stock');ShitouResearchIntegration.clearStockQuery();
     globalThis.shitouGetLastReportV82=()=>raw;
     document.getElementById('stockInput').value=String(raw.stock||raw.code);
     ShitouResearchIntegration.captureStockQuery(raw);ShitouResearchIntegration.mountStock(raw);
     document.getElementById('result').style.display='block';ShitouWorkspaceV831.renderSummary();
     const a=ShitouResearchIntegration.getCurrentStock()?.analysis;
     return {code:a?.code,date:a?.date,available:a?.validation?.technicalModelAvailable===true};
    },raw);
    assert.equal(current.code,q.code);assert.equal(current.date,manifest.date);
    await openStockTools(page);
    const button=page.locator('#stockLifeReportButton');
    assert.equal(await button.count(),1);assert.ok(await button.isVisible());
    await button.click();
    if(current.available&&item.bars<4){
     assert.equal(item.ready,false);
     assert.equal(raw.canonicalBars.length,item.bars);
     const message=q.code+'｜目前只有 '+item.bars+' 天連續收盤資料，畫生命線圖至少需要 4 天，還差 '+(4-item.bars)+' 天。這次不出圖。';
     assert.equal(await page.locator('#restoredStockImageStatus').textContent(),message);
     assert.equal(await page.evaluate(()=>document.getElementById('imagePreviewModal')?.classList.contains('show')||false),false);
     assert.equal(await page.evaluate(()=>ShitouImageShareV1.getState()),null);
     output.push({code:q.code,status:'PASS',ready:false,history:item.bars,report:'INSUFFICIENT_DATA_REJECTED'});
     continue;
    }
    if(!current.available){
     // An explicitly unavailable official history must not be turned into a
     // fabricated technical report. A ready receipt must never take this path.
     assert.notEqual(item.ready,true,q.code+' ready receipt lacks technical model');
     await page.waitForFunction(()=>/請先完成個股盤後查詢及資料核對/.test(document.getElementById('restoredStockImageStatus')?.textContent||''));
     assert.equal(await page.evaluate(()=>document.getElementById('imagePreviewModal')?.classList.contains('show')||false),false);
     assert.equal(await page.evaluate(()=>ShitouImageShareV1.getState()),null);
     output.push({code:q.code,status:'PASS',ready:item.ready,history:item.bars,report:'INSUFFICIENT_DATA_REJECTED'});
     continue;
    }
    await page.waitForFunction(()=>{const i=document.getElementById('imagePreviewImg');return i?.complete&&i.naturalWidth===1284&&((pages)=>pages?.length===4||(pages?.length===5&&!!pages[4].dataset.v936StructureAudit))(ShitouLifeViewer94.getState()?.pages)&&ShitouImageShareV1.getState()?.files?.length>0;},null,{timeout:60000});
    assert.match(await page.locator('#restoredStockImageStatus').textContent(),new RegExp(q.code+'｜'+manifest.date));
    const pages=await page.evaluate(async()=>{
     const output=[];
     for(const p of ShitouLifeViewer94.getState().pages.slice(0,4)){
      const audit=JSON.parse(p.dataset.life98Audit),canvas=p.renderExportRegion();
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!blob)throw Error('PNG export returned null');
      const view=new DataView(await blob.arrayBuffer());
      output.push({audit,bytes:blob.size,width:view.getUint32(16),height:view.getUint32(20),magic:!!p.dataset.heikinAshiAudit});
      canvas.width=canvas.height=1;
     }
     return output;
    });
    assert.equal(pages.length,4);
    for(const [index,p] of pages.entries()){
     const a=p.audit,model=a.model||a;
     assert.equal(model.code,q.code);assert.equal(model.date,manifest.date);
     assert.equal(p.width,1284);assert.equal(p.height,2778);assert.ok(p.bytes>10000);
     assert.equal(a.affectsEligibility,false);assert.equal(a.affectsRanking,false);
     if(item.ready)assert.equal(model.close,raw.close);
     if(index===2)assert.ok(a.explanationStatus,'risk explanation must remain');
     assert.equal(p.magic,index===3);
     if(index===3){assert.equal(a.pageType,'HEIKIN_ASHI_APPENDIX');assert.equal(a.realPriceOnly,true);assert.equal(a.source,'VERIFIED_LIFELINE_COMPLETED_OHLC');}
    }
    if(item.ready)assert.ok(Number.isFinite(pages[0].audit.model.ma[60]));
    output.push({code:q.code,status:'PASS',ready:item.ready,history:item.bars,close:pages[0].audit.model.close,pages:4});
    await page.evaluate(()=>closeInfographicPreviewV3328());
   }catch(e){output.push({code:q.code,status:'FAIL',error:e.stack||e.message});}
   if(output.length%10===0)console.log('FINANCIAL_REPORT_PROGRESS '+output.length+'/'+finance.length+' failed='+output.filter(x=>x.status==='FAIL').length);
  }
  fs.writeFileSync(path.join(out,'financial-acceptance.json'),JSON.stringify({date:manifest.date,checked:output.length,passed:output.filter(x=>x.status==='PASS').length,failed:output.filter(x=>x.status==='FAIL'),rows:output,errors},null,2));
  assert.deepEqual(output.filter(x=>x.status==='FAIL'),[],'some financial reports failed');
  assert.deepEqual(errors,[],'browser page errors');
  console.log('V911_FINANCIAL_REPORT_BROWSER_PASS '+output.length+' financial stocks: four PNG pages or verified insufficient-history rejection');
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));}
})().catch(e=>{console.error(e);process.exitCode=1;});
