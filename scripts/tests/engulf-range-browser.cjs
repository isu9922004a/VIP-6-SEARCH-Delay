'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium}=require('playwright-core'),F=require('./engulf-range-fixtures.cjs');
const root=path.resolve(__dirname,'../..'),out=path.resolve(root,'../engulf-range-browser'),results=[];fs.mkdirSync(out,{recursive:true});
const b=F.bars(80);b[b.length-1]={...b.at(-1),open:20.5,close:20,high:21,low:19.5};F.append(b,{open:19.95,close:21.1,high:21.2,low:19.4,volume:150000});const fixture=F.report(b,{originalB:21.3,originalInvalidation:18.9});
const server=http.createServer((req,res)=>{const p=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname)),f=p===root?path.join(root,'index.html'):p;if(p!==root&&!p.startsWith(root+path.sep)){res.writeHead(403);return res.end();}fs.readFile(f,(err,bytes)=>{if(err){res.writeHead(404);return res.end();}res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.html')?'text/html':'application/json');res.end(bytes);});});
async function check(name,fn){try{console.log('START',name);const details=await fn();results.push({name,status:'PASS',details});console.log('PASS',name);}catch(e){results.push({name,status:'FAIL',error:e.stack});console.log('FAIL',name,e.message);}}
(async()=>{let browser;await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));try{
 browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 const live=process.env.ENGULF_LIVE_ORIGIN,base=(live||process.env.RESEARCH_BROWSER_ORIGIN||`http://127.0.0.1:${server.address().port}/`).replace(/\/?$/,'/'),allowedOrigin=new URL(base).origin;
 const page=await browser.newPage({viewport:{width:428,height:926},deviceScaleFactor:3,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'}),errors=[];page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.stack));if(!live)await page.route('**/*',route=>new URL(route.request().url()).origin===allowedOrigin?route.continue():route.abort());
 await page.goto(base,{waitUntil:'load'});
 if(live){
  await page.evaluate(()=>{
   ShitouWorkspaceV831.select('stock');window.__liveEngulfShares=[];
   Object.defineProperty(navigator,'canShare',{configurable:true,value:arg=>arg.files?.length===1});
   Object.defineProperty(navigator,'share',{configurable:true,value:async arg=>{
    const file=arg.files[0],active=navigator.userActivation.isActive;
    const bytes=new Uint8Array(await file.arrayBuffer());
    window.__liveEngulfShares.push({name:file.name,type:file.type,active,files:arg.files.length,signature:[...bytes.slice(0,3)]});
   }});
  });
  await page.locator('#stockInput').fill('2313');await page.locator('#searchButton').click();
  const panel=page.locator('#stockEngulfRange');await panel.waitFor({state:'visible',timeout:120000});
  const evidence=await panel.evaluate(d=>({open:d.open,code:d.dataset.code,date:d.dataset.date,reported:shitouGetLastReportV82()?.closeDate}));
  assert.equal(evidence.open,false);assert.equal(evidence.code,'2313');assert.match(evidence.date,/^\d{4}-\d{2}-\d{2}$/);assert.equal(evidence.date,evidence.reported);
  await panel.locator('summary').click();await panel.locator('.engulf-range-actions button').click();
  await page.waitForFunction(()=>document.getElementById('imagePreviewModal')?.classList.contains('show')&&ShitouImageShareV1.getState()?.files?.length===1,null,{timeout:45000});
  const [download]=await Promise.all([page.waitForEvent('download',{timeout:15000}),page.locator('#imageDownloadLink').click()]);
  const png=fs.readFileSync(await download.path());assert.equal(png.readUInt32BE(0),0x89504e47);
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1284,2778]);
  const name=await page.evaluate(()=>ShitouImageShareV1.getState().files[0].name);
  await page.locator('#imageShareButton').click();await page.waitForFunction(()=>window.__liveEngulfShares.length===1);
  assert.deepEqual(await page.evaluate(()=>window.__liveEngulfShares[0]),{name,type:'image/jpeg',active:true,files:1,signature:[255,216,255]});
  await page.evaluate(()=>closeInfographicPreviewV3328());
  await page.locator('#stockInput').fill('2603');await page.locator('#searchButton').click();
  await page.waitForFunction(()=>document.getElementById('stockEngulfRange')?.dataset.code!=='2313');
  console.log('PASS verified production stock panel, PNG, file share and old stock invalidation',JSON.stringify(evidence));
  return;
 }
 await check('stock application shared modules and six controls load',async()=>{assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>!!ShitouStructureContext.confirmationResearch&&!!ShitouEngulfRangeReport&&['momentumScanButton','dayTradeScanButton','strongStockScanButton','mainForceLifelineRun','lowBaseRun','macdPlusScanButton'].every(id=>document.getElementById(id))));});
 await check('stock panel is folded by default without changing the original export controls',async()=>{
  const x=await page.evaluate(r=>{
   ShitouWorkspaceV831.select('stock');document.getElementById('result').style.display='block';
   window.shitouGetLastReportV82=()=>r;
   const query=ShitouResearchIntegration.captureStockQuery(r,{activate:true});window.__engulfA=query.analysis;
   ShitouResearchIntegration.mountStock(r);ShitouWorkspaceV831.renderSummary();
   const panel=document.getElementById('stockEngulfRange');
   return {exists:panel?.parentElement?.id==='result',open:panel?.open,code:panel?.dataset.code,date:panel?.dataset.date,
    source:{code:query.analysis.code,date:query.analysis.date},modal:ShitouWorkspaceV831.getState().modal,
    exports:['generateStockBeginnerImageButton','generateStockBeginnerWatermarkImageButton','generateStockProfessionalImageButton','generateStockProfessionalWatermarkImageButton'].filter(id=>document.querySelectorAll('#stockReportActionsPanel #'+id).length===1).length};
  },fixture);
  assert.deepEqual(x,{exists:true,open:false,code:x.source.code,date:x.source.date,source:x.source,modal:null,exports:4});
 });
 await check('mobile 428px, 390px and desktop single column have no overlap or overflow',async()=>{await page.locator('#stockEngulfRange summary').click();for(const width of [428,390,1280]){await page.setViewportSize({width,height:926});const x=await page.locator('#stockEngulfRange').evaluate(e=>({left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right,scroll:e.scrollWidth,client:e.clientWidth,rows:[...e.querySelectorAll('dl>div')].map(x=>{const r=x.getBoundingClientRect();return {top:r.top,bottom:r.bottom};})}));assert.ok(x.left>=0&&x.right<=width+.5,JSON.stringify(x));assert.ok(x.scroll<=x.client+1);assert.ok(x.rows.every((r,i)=>!i||r.top>=x.rows[i-1].bottom));}await page.setViewportSize({width:428,height:926});await page.locator('#stockEngulfRange').screenshot({path:path.join(out,'iPhone12ProMax-research.png'),timeout:10000,animations:'disabled'});});
 await check('both 1284x2778 PNG modes share every field with text and do not clip',async()=>{const values=await page.evaluate(()=>{const before=JSON.stringify(__engulfA),text=ShitouResearchReport.view(__engulfA).engulfRange.fields;return [false,true].map(watermarked=>{const c=ShitouEngulfRangeReport.page(__engulfA,{watermarked});return {text,audit:JSON.parse(c.dataset.engulfRangeAudit),unchanged:before===JSON.stringify(__engulfA),png:c.toDataURL('image/png')};});});for(const [i,v] of values.entries()){assert.deepEqual(v.audit.fields,v.text);assert.equal(v.audit.noClipping,true);assert.equal(v.unchanged,true);assert.ok(v.audit.sections.every(s=>s.bottom<=2580));const bytes=Buffer.from(v.png.split(',')[1],'base64');assert.equal(bytes.readUInt32BE(16),1284);assert.equal(bytes.readUInt32BE(20),2778);fs.writeFileSync(path.join(out,`research-${i?'watermark':'plain'}.png`),bytes);}return values.map(x=>({watermarked:x.audit.watermarked,minFont:x.audit.minFont,fieldCount:x.audit.fields.length}));});
 await check('new PNG reuses original modal and native LINE single-file share',async()=>{await page.evaluate(()=>{window.__engulfShares=[];Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});Object.defineProperty(navigator,'share',{configurable:true,value:async value=>{__engulfShares.push(value.files.map(f=>({name:f.name,type:f.type,size:f.size})));}});});await page.locator('#stockEngulfRange .engulf-range-actions button').first().click();await page.waitForFunction(()=>document.getElementById('imagePreviewModal')?.textContent.includes('吞沒'),null,{timeout:10000});await page.waitForFunction(()=>ShitouImageShareV1.getState()?.files?.length===1,null,{timeout:15000});const buttons=await page.locator('#imagePreviewModal button').allTextContents();const share=page.locator('#imageShareButton');await share.click({timeout:15000});await page.waitForTimeout(200);const shares=await page.evaluate(()=>__engulfShares);assert.equal(shares.length,1);assert.equal(shares[0].length,1);assert.equal(shares[0][0].type,'image/jpeg');await page.evaluate(()=>{if(typeof closeInfographicPreviewV3328==='function')closeInfographicPreviewV3328();});return {buttons,shares};});
 await check('clearing a stock query removes its panel and prevents the detached button from opening old images',async()=>{
  const x=await page.evaluate(async()=>{
   const panel=document.getElementById('stockEngulfRange'),button=panel.querySelector('button');
   ShitouResearchIntegration.clearStockQuery();await button.onclick();
   return {attached:panel.isConnected,active:document.getElementById('imagePreviewModal')?.classList.contains('show')||false,shareFiles:ShitouImageShareV1.getState()?.files?.length||0};
  });
  assert.deepEqual(x,{attached:false,active:false,shareFiles:0});
 });
 await page.clock.setFixedTime(new Date(require('../../data/index/TAIEX.json').closeDate+'T14:00:00Z'));await page.goto(new URL('market-outlook.html',base).href,{waitUntil:'load'});try{await page.waitForFunction(()=>window.independentMarketState?.()?.state==='AVAILABLE');}catch(e){console.log('MARKET DIAGNOSTIC',JSON.stringify(await page.evaluate(()=>({text:document.body.textContent,state:window.independentMarketState?.(),modules:typeof ShitouStructureContext}))),errors);throw e;}
 await check('independent index uses same verified calculation and closed panel',async()=>{const x=await page.evaluate(()=>({state:independentMarketState().engulfRangeResearch.state,open:document.querySelector('#market-engulf-range details').open,code:independentMarketState().code}));assert.equal(x.state,'RESEARCH_ONLY');assert.equal(x.open,false);assert.equal(x.code,'TAIEX');return x;});
 await check('index research PNG reuses existing modal, download and LINE; original chart PNG preserved',async()=>{await page.locator('#market-engulf-range details').evaluate(e=>e.open=true);await page.locator('#market-engulf-range button').first().click();await page.waitForFunction(()=>document.getElementById('simpleMarketReportDialog')?.open);const x=await page.evaluate(()=>{const dialog=document.getElementById('simpleMarketReportDialog'),s=independentMarketReportSnapshot(),old=ShitouMarketSimpleReport.page(s);return {title:dialog.querySelector('h2').textContent,audit:JSON.parse(dialog.dataset.reportAudit),fields:ShitouEngulfRangeReport.view(s.analysis).fields,download:dialog.querySelector('a').download,share:!!document.getElementById('simpleMarketLineShareButton'),oldWidth:old.width,oldHeight:old.height};});assert.match(x.title,/吞沒/);assert.deepEqual(x.audit.fields,x.fields);assert.match(x.download,/吞沒箱體研究/);assert.equal(x.share,true);assert.equal(x.oldWidth,1284);assert.ok(x.oldHeight>=2778&&x.oldHeight<=8192);});
 await check('stock and index pages have no uncaught JavaScript errors',async()=>assert.deepEqual(errors,[]));
 }finally{if(browser)await browser.close();server.close();fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));if(results.some(r=>r.status==='FAIL'))process.exitCode=1;}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
