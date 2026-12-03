'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const root=path.resolve(__dirname,'../..'),live=process.env.MARKET_PNG_LIVE_ORIGIN;
const server=http.createServer((req,res)=>{
 const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
 if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
 fs.readFile(file,(error,body)=>{if(error){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',/\.m?js$/.test(file)?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'application/json');res.end(body);});
});
(async()=>{
 let browser;
 if(!live)await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  const base=(live||'http://127.0.0.1:'+server.address().port).replace(/\/?$/,'/');
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:428,height:926},isMobile:true,hasTouch:true,acceptDownloads:true});
  await page.addInitScript(()=>{
   window.marketShareCalls=[];
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});
   Object.defineProperty(navigator,'canShare',{configurable:true,value:req=>req.files?.length===1});
   Object.defineProperty(navigator,'share',{configurable:true,value:async req=>{
    const active=navigator.userActivation.isActive,file=req.files[0];
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()));
    window.marketShareCalls.push({name:file.name,type:file.type,active,count:req.files.length,hash:[...digest].map(v=>v.toString(16).padStart(2,'0')).join('')});
   }});
  });
  if(!live){
   const date=require('../../data/index/TAIEX.json').closeDate;
   await page.clock.setFixedTime(new Date(date+'T14:00:00Z'));
   await page.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
  }
  await page.goto(new URL('market-outlook.html',base).href,{waitUntil:'load',timeout:60000});
  await page.waitForFunction(()=>window.independentMarketState?.()?.state==='AVAILABLE',null,{timeout:60000});
  const rows=[];
  for(const marked of [false,true]){
   const id='marketSimpleAnalysis'+(marked?'Watermark':'')+'Button',button=page.locator('#'+id);
   assert.equal(await button.count(),1);await button.click();
   const dialog=page.locator('#simpleMarketReportDialog');
   await page.waitForFunction(()=>document.getElementById('simpleMarketReportDialog')?.open,null,{timeout:45000});
   const audit=await dialog.evaluate(d=>JSON.parse(d.dataset.reportAudit));
   const size=await dialog.locator('img').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight];});
   assert.equal(audit.watermarked,marked);assert.equal(audit.noClipping,true);
   assert.match(audit.date,/^\d{4}-\d{2}-\d{2}$/);assert.equal(size[0],1284);assert.ok(size[1]>=2778);
   assert.deepEqual(size,[audit.width,audit.height]);
   const [download]=await Promise.all([page.waitForEvent('download',{timeout:15000}),dialog.locator('a[download]').click()]);
   const bytes=fs.readFileSync(await download.path()),name=download.suggestedFilename();
   assert.equal(bytes.readUInt32BE(0),0x89504e47);
   assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],size);
   assert.ok(name.includes((marked?'浮水印版':'無浮水印')+'_TAIEX_'+audit.date));
   const hash=crypto.createHash('sha256').update(bytes).digest('hex');
   await dialog.locator('#simpleMarketLineShareButton').click();
   await page.waitForFunction(n=>window.marketShareCalls.length===n,rows.length+1);
   const share=await page.evaluate(()=>window.marketShareCalls.at(-1));
   assert.deepEqual(share,{name,type:'image/png',active:true,count:1,hash});
   await dialog.getByRole('button',{name:'關閉'}).click();await page.waitForFunction(()=>!document.getElementById('simpleMarketReportDialog')?.open);
   rows.push({id,date:audit.date,width:size[0],height:size[1],hash});
  }
  assert.equal(rows[0].date,rows[1].date);
  assert.notEqual(rows[0].hash,rows[1].hash);
  console.log(JSON.stringify({status:'PASS',live:!!live,rows},null,2));
 }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
