const {chromium}=require('playwright-core');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const base=path.resolve(__dirname,'../..');
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost'),p=path.resolve(base,'.'+url.pathname);
 if(!p.startsWith(base+path.sep)||!['/postclose-context-v955.mjs','/postclose-context-page-v955.mjs','/data/index/TAIEX.json','/data/research/2026-12-18/2330.json'].includes(url.pathname))return res.writeHead(404).end();
 res.setHeader('content-type',p.endsWith('.json')?'application/json':'text/javascript');fs.createReadStream(p).pipe(res);
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:428,height:926},deviceScaleFactor:3});
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  const r=await page.evaluate(async()=>{
   const {postcloseContext}=await import('/postclose-context-v955.mjs');
   const {makeContextPage}=await import('/postclose-context-page-v955.mjs');
   const output=[];
   for(const [code,name,file,index] of [['TAIEX','台灣加權指數','/data/index/TAIEX.json',true],['2330','台積電','/data/research/2026-12-18/2330.json',false]]){
    const raw=await (await fetch(file)).json(),context=postcloseContext(raw,{index});
    const report=makeContextPage(context,{document,code,name,date:raw.closeDate,index});
    const c=report.renderExportRegion(),b=await new Promise(resolve=>c.toBlob(resolve));
    c.style.width='100%';c.style.height='auto';document.body.append(c);
    output.push({code,state:context.state,width:c.width,height:c.height,bytes:b.size,lines:context.lines,filename:report.filename});
   }
   return output;
  });
  assert.deepEqual(r.map(x=>[x.code,x.state,x.width,x.height]),[['TAIEX','RESEARCH_ONLY',1284,2778],['2330','RAW_REFERENCE_ONLY',1284,2778]]);
  assert.ok(r.every(x=>x.bytes>30000&&x.filename.endsWith('.png')));
  await page.screenshot({path:process.argv[2]||'/tmp/v955-context-preview.png',fullPage:true});
  console.log(JSON.stringify(r));
  // Also exercise the user's actual market page button, including the existing
  // preview viewer, on the recorded completed session and mobile viewport.
  const market=await browser.newPage({viewport:{width:428,height:926},isMobile:true,hasTouch:true,deviceScaleFactor:3});
  await market.clock.setFixedTime(new Date('2026-12-18T16:45:00+08:00'));
  const origin='https://v955-market.test';
  await market.route('**/*',route=>{
   const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
   const f=path.resolve(base,'.'+u.pathname);
   if(!f.startsWith(base+path.sep)||!fs.existsSync(f))return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:({'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'})[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
  });
  await market.goto(origin+'/market-outlook.html',{waitUntil:'load'});
  await market.locator('#marketContextReportButton').click();
  await market.waitForFunction(()=>{const pages=ShitouLifeViewer94.getState()?.pages,i=document.getElementById('imagePreviewImg');return pages?.length===1&&!!pages[0].dataset.postcloseContextAudit&&i?.complete&&i.naturalWidth===1284&&i.naturalHeight===2778;},null,{timeout:45000});
  const audit=await market.evaluate(()=>JSON.parse(ShitouLifeViewer94.getState().pages[0].dataset.postcloseContextAudit));
  assert.deepEqual([audit.code,audit.date,audit.state,audit.affectsRanking],['TAIEX','2026-12-18','RESEARCH_ONLY',false]);
  console.log('V955_MARKET_ENTRY_PASS');
  await market.close();
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
