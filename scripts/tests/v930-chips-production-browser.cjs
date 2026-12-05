'use strict';
// Serve the actual frontend build output, with actual official published chips and current receipts.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),site=path.resolve(process.argv[2]||root),out=path.resolve(process.argv[3]||'evidence/v930/chips-production');fs.mkdirSync(out,{recursive:true});
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.jpg':'image/jpeg','.png':'image/png'};
(async()=>{
 const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost'),f=path.resolve(site,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));if(!f.startsWith(site+path.sep)){res.writeHead(403);return res.end();}fs.readFile(f,(err,b)=>{res.writeHead(err?404:200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});res.end(err?'':b);});});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base=process.env.V930_CHIPS_LIVE_URL||'http://127.0.0.1:'+server.address().port+'/',origin=new URL(base).origin,results=[];const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{
  for(const width of [375,390,428,768,1440]){
   const p=await browser.newPage({viewport:{width,height:width>=1000?1000:926},acceptDownloads:true}),errors=[];p.on('pageerror',e=>errors.push(e.stack));await p.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());await p.addInitScript(()=>{globalThis.chipsShareCalls=[];Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});Object.defineProperty(navigator,'share',{configurable:true,value:async x=>{globalThis.chipsShareCalls.push({keys:Object.keys(x),files:x.files?.map(f=>({name:f.name,size:f.size,type:f.type}))});}});});await p.goto(base,{waitUntil:'load'});
   await p.evaluate(()=>ShitouWorkspaceV831.select('filters','chips'));await p.waitForSelector('.chips-bubble-node',{timeout:25000});
   const info=await p.evaluate(()=>{const s=ShitouChipsUiV1.getState();return {date:s.sectorDoc.tradeDate,cohort:s.sectorDoc.completeCohortCount,sectors:s.sectorDoc.sectors.length,ready:s.sectorDoc.productionReady,overflow:document.documentElement.scrollWidth>innerWidth+1};});assert.equal(info.ready,true);assert.equal(info.overflow,false);
   await p.waitForFunction(()=>document.querySelector('#chipsHealthStatusV935')?.dataset.state);
   const health=await p.locator('#chipsHealthV935').innerText();
   assert.match(health,/最新確認交易日：\d{4}-\d{2}-\d{2}/);
   assert.ok(health.includes(info.date),'health center displays the archived chips date');
   assert.match(health,/不是實際成交金額/);
   if(await p.evaluate(()=>ShitouChipsUiV1.getState().sectorDoc.stale))
     assert.match(health,/不能當作最新交易日/);
   await p.getByRole('button',{name:'核對六套策略的盤後日期'}).click();
   await p.waitForFunction(()=>document.querySelectorAll('#chipsRankHealthV935 li').length===6);
   assert.match(await p.locator('#chipsRankHealthV935 [role=status]').innerText(),/套已核驗；其中/);
   await p.waitForSelector('#chipsWarRoomV935');
   const overview=await p.locator('#chipsWarRoomV935').innerText();
   assert.ok(overview.includes(info.date));
   assert.match(overview,/【白話解讀】/);
   assert.match(overview,/市場情緒.*暫不顯示分數/);
   await p.locator('#chipsWarRoomV935 summary').filter({hasText:'資金流入 TOP 8'}).click();
   assert.ok(await p.locator('#chipsWarRoomV935 details[open] li').count()>0 || (await p.locator('#chipsWarRoomV935 details[open]').innerText()).includes('沒有符合此條件'));
   await p.locator('#chipsHealthV935 summary').click();
   assert.equal(await p.locator('#chipsHealthV935').getAttribute('open'),null);
   assert.match(await p.locator('#chipsBubbleToolbar').innerText(),/非實際成交金額/);assert.doesNotMatch(await p.locator('#chipsBubbleToolbar').innerText(),/候選研究資料/);
   await p.locator('[data-bmode="all"]').click();assert.equal(await p.locator('.chips-bubble-node').count(),info.sectors);
   const geometry=await p.locator('.chips-bubble-node circle').evaluateAll(nodes=>nodes.map(n=>({x:+n.getAttribute('cx'),y:+n.getAttribute('cy'),r:+n.getAttribute('r')})));
   assert.equal(geometry.length,info.sectors,'every bubble must have measurable geometry');const overlap=geometry.flatMap((a,i)=>geometry.slice(i+1).filter(b=>Math.hypot(a.x-b.x,a.y-b.y)<a.r+b.r-1));assert.equal(overlap.length,0,'bubble circles overlap');
   await p.locator('[data-quad="accelerate"]').click();const count=await p.locator('.chips-bubble-node').count();assert.ok(count>0&&count<info.sectors);await p.locator('#chipsResetFilter').click();assert.equal(await p.locator('.chips-bubble-node').count(),info.sectors);
   const code=await p.evaluate(()=>{const d=ShitouChipsUiV1.getState().sectorDoc;return d.topStocks.buy1d[0].code;});
   await p.evaluate(async({code,date})=>{const raw=await(await fetch('./data/research/'+date+'/'+code+'.json')).json();globalThis.shitouGetLastReportV82=()=>raw;document.getElementById('stockInput').value=raw.name+'｜'+code;document.getElementById('result').style.display='block';ShitouWorkspaceV831.select('stock');ShitouWorkspaceV831.renderSummary();document.getElementById('result').appendChild(document.createElement('div'));},{code,date:info.date});await p.waitForSelector('#stockChipsCardV90 .stock-chips-svg');assert.match(await p.locator('#stockChipsCardV90').innerText(),new RegExp(code));assert.equal(await p.locator('#stockChipsInlineHostV930').isVisible(),true);assert.equal(await p.locator('.stock-chips-svg rect').count(),20);await p.locator('[data-sc-series="foreign"]').click();
   const canonical=await p.locator('#stockInput').inputValue();await p.locator('#stockInput').fill(code==='2330'?'2317':'2330');await p.waitForFunction(()=>document.getElementById('stockChipsInlineHostV930').hidden);await p.locator('#stockInput').fill(canonical);await p.waitForSelector('#stockChipsCardV90 .stock-chips-svg');
   await p.evaluate(()=>ShitouWorkspaceV831.openReport('full'));await p.waitForFunction(()=>document.getElementById('stockChipsCardV90')?.parentElement?.id==='result');assert.equal(await p.locator('#stockChipsCardV90').isVisible(),true);await p.evaluate(()=>ShitouWorkspaceV831.closeReport());await p.waitForFunction(()=>document.getElementById('stockChipsCardV90')?.parentElement?.id==='stockChipsInlineHostV930');
   await p.evaluate(()=>{const input=document.getElementById('stockInput');input.value='2454';input.dispatchEvent(new Event('input'));});assert.equal(await p.locator('#stockChipsInlineHostV930').isVisible(),false);await p.evaluate(code=>{const input=document.getElementById('stockInput');input.value=code;input.dispatchEvent(new Event('input'));},code);assert.equal(await p.locator('#stockChipsInlineHostV930').isVisible(),true);
   await p.screenshot({path:path.join(out,'stock-chips-'+width+'.png'),fullPage:false});await p.evaluate(()=>ShitouWorkspaceV831.select('filters','chips'));assert.equal(await p.locator('#stockChipsInlineHostV930').isVisible(),false);await p.screenshot({path:path.join(out,'sector-'+width+'.png'),fullPage:false});
   if(width===428){await p.locator('#chipsImage930').click();await p.waitForFunction(()=>document.getElementById('imagePreviewImg')?.naturalWidth===1284&&!document.getElementById('imageShareButton')?.disabled);await p.screenshot({path:path.join(out,'chips-image-preview.png')});const download=p.waitForEvent('download',{timeout:12000}).catch(()=>null);await p.locator('#imageDownloadLink').click();const file=await download;if(!file){console.log('CHIPS_DOWNLOAD_FAILED',await p.evaluate(()=>({url:location.href,link:document.getElementById('imageDownloadLink').outerHTML,note:document.getElementById('imagePreviewNote').textContent,modal:document.getElementById('imagePreviewModal').className})));throw Error('Download click did not produce a file');}await file.saveAs(path.join(out,'sector-report.png'));const bytes=fs.readFileSync(path.join(out,'sector-report.png'));assert.equal(bytes.readUInt32BE(16),1284);assert.ok(bytes.length>15000);await p.locator('#imageShareButton').click();const shares=await p.evaluate(()=>chipsShareCalls);assert.equal(shares.length,1);assert.deepEqual(shares[0].keys,['files']);assert.ok(shares[0].files.every(f=>f.size>0&&/^image\//.test(f.type)));await p.locator('#imagePreviewModal .image-modal-close').click();}
   if(width<=428){assert.deepEqual(await p.locator('#mobileBottomDockV90 [data-mdock] span').allTextContents(),['大盤','個股','籌碼','策略']);assert.equal(await p.locator('.up-nav').isVisible(),false);}
   assert.deepEqual(errors,[]);results.push({width,...info,stock:code,allSectors:info.sectors,noBubbleOverlap:true});await p.close();
  }
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({site:base,packaged:fs.existsSync(path.join(site,'frontend-v924-manifest.json')),results},null,2));console.log('V930_CHIPS_PRODUCTION_PASS '+JSON.stringify(results));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
