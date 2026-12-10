'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..');
const actual=require('../../data/web-strategy-ranks/2026-12-03/strategy-6.json');
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+url.pathname);
 if(url.pathname==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html lang=zh-TW><meta name=viewport content="width=device-width,initial-scale=1"><body><main id=tests></main></body>');}
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
 res.setHeader('Content-Type',url.pathname.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));
});
(async()=>{let browser;await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  const sizes=await page.evaluate(async actual=>{
   const m=await import('/strategy-ranking-image-v943.mjs');
   const jump=await import('/stock-jump-v940.mjs');
   let sizes=[];const tests=document.querySelector('#tests');
   for(const key of [1,2,3,4,5,6,'short','ai']){
    const model=m.rankingModels(key,actual,{archive:true})[0],c=m.renderRankingPage(document,model);
    const aud=JSON.parse(c.dataset.rankingAudit);sizes.push({size:[c.width,c.height],page:aud.page,pages:aud.pages,codes:aud.codes.length});
    const host=document.createElement('section');tests.append(host);
    m.mountRankingImages(host,key,actual,{archive:true});c.width=0;
   }
   Object.defineProperty(navigator,'canShare',{value:x=>x.files[0].type==='image/png',configurable:true});
   Object.defineProperty(navigator,'share',{value:async x=>{window._shared={type:x.files[0].type,name:x.files[0].name,size:x.files[0].size,active:navigator.userActivation.isActive};},configurable:true});
   const host=document.createElement('section');host.id='native';tests.append(host);
   jump.decorateStockCandidates(6,host,{tradeDate:actual.date,complete:true,all:actual.rows,top:actual.top8});
   return sizes;
  },actual);
  assert.ok(sizes.every(x=>x.size.join('x')==='1284x2778'&&x.codes===8&&x.pages===2));
  assert.equal(await page.locator('[data-strategy-ranking-image]').count(),9);
  await page.locator('#native').getByRole('button',{name:'全部候選排名圖片'}).click();
  const dialog=page.getByRole('dialog');await dialog.getByText('第 1/2 頁｜在 iPhone 分享選單選 LINE。').waitFor();await dialog.locator('img').evaluate(img=>img.decode());
  await dialog.getByRole('button',{name:'下一頁'}).click();
  await dialog.getByText('第 2/2 頁｜在 iPhone 分享選單選 LINE。').waitFor();
  await dialog.getByRole('button',{name:'分享到 LINE'}).click();
  const s=await page.evaluate(()=>window._shared);
  assert.equal(s.type,'image/png');assert.ok(s.active&&s.size>10000);assert.match(s.name,/第2頁/);
  await page.evaluate(()=>Object.defineProperty(navigator,'canShare',{value:()=>false,configurable:true}));
  await dialog.getByRole('button',{name:'分享到 LINE'}).click();
  await dialog.getByText('這裡無法直接分享圖片，請先儲存 PNG，再到 LINE 傳送。').waitFor();
  await dialog.getByRole('button',{name:'上一頁'}).click();await dialog.getByText('第 1/2 頁｜在 iPhone 分享選單選 LINE。').waitFor();
  const dl=page.waitForEvent('download');await dialog.getByText('儲存 PNG').click();
  const download=await dl, b=fs.readFileSync(await download.path());assert.equal(b.readUInt32BE(16),1284);assert.equal(b.readUInt32BE(20),2778);
  if(process.env.RANKING_PREVIEW)await download.saveAs(process.env.RANKING_PREVIEW);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'PASS',strategies:8,pages:2,size:'1284×2778',pngBytes:b.length,nativeShareSimulation:true,downloadFallback:true}));
 }finally{await browser?.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
