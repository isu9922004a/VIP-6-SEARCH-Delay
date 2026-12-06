'use strict';
const openStockTools=require('./open-stock-tools-v939.cjs');
// One display template for every stock. Replay real archived OHLCV; no live API calls.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{chromium,webkit}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),out=path.resolve(process.argv[2]||'/tmp/stock-wave-clear'),before=process.env.STOCK_WAVE_BEFORE||'/tmp/stock-wave-clear-before',snapshot=require('../../data/market/latest.json'),codes=['1416','3702','6561','3005','6443','2492','2363','2221','1476','4526','4743','5904','8111'];fs.mkdirSync(out,{recursive:true});
// Original-method reference values supplied by the user's dated report images.
// These test-only display inputs never modify or seed the strategy engine/production code.
const userReferences={'6561':{date:'2026-11-06',close:337.5,values:[344,null,307.5]},'3005':{date:'2026-11-06',close:116.5,values:[117.5,112,104]},'2221':{date:'2026-11-06',close:143.5,values:[168,126.5,110]}};
const files=new Set(['elliott-wave-stock-beginner-v1.js','elliott-wave-report-v1.js','elliott-wave-visual-v1.js']),hash=s=>crypto.createHash('sha256').update(Buffer.from(s.split(',')[1],'base64')).digest('hex'),results={scope:'Completed official archive, identical input on both versions; optional original-method levels copied from the matching user report images and identified as test-only display references. No predictive performance claim.',date:snapshot.tradeDateIso,stocks:[],unchangedImages:[],errors:[]};
// Intercept network fixtures only. WebKit must load preview blob URLs from the browser.
(async()=>{let browser;try{browser=process.env.REPORT_BROWSER==='webkit'?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});let previousImages;const previousStocks={};
 async function openStockPage(mode){
  const page=await browser.newPage({viewport:{width:390,height:950},deviceScaleFactor:1,isMobile:true,hasTouch:true,acceptDownloads:true});page.on('pageerror',e=>results.errors.push({mode,error:e.message}));await page.clock.setFixedTime(new Date(snapshot.tradeDateIso+'T14:00:00Z'));
  await page.route(/^https?:\/\//,r=>{const u=new URL(r.request().url());if(u.origin!=='https://wave-clear.test')return r.abort();const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!file.startsWith(root+path.sep))return r.abort();const alt=mode==='before'&&files.has(path.basename(file))?path.join(before,path.basename(file)):file;if(!fs.existsSync(alt))return r.fulfill({status:404,body:''});return r.fulfill({contentType:/\.m?js$/.test(file)?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'application/json',body:fs.readFileSync(alt)});});
  await page.goto('https://wave-clear.test/',{waitUntil:'load'});await page.evaluate(()=>document.fonts.ready);await page.evaluate(async s=>{const D=ShitouSelectionDataV2;D.reset();ShitouOfficialResearchHistory.reset();D.bind({map:new Map(s.rows.map(q=>[q.code,q])),snapshotRows:s.rows.length,meta:{total:s.rows.length,targetTradeDate:s.tradeDateIso,completedTradeDate:s.tradeDateIso,expectedTradeDate:s.tradeDateIso,twseQuoteDate:s.tradeDateIso,tpexQuoteDate:s.tradeDateIso,marketCoverageReady:true,industryCoverageReady:true,snapshotTimelinessReady:true,snapshotContentSha256:s.contentSha256}});await D.prepareResearchEvidence();},snapshot);
  return page;
 }
 for(const mode of ['before','after']){
  const page=await openStockPage(mode);
  for(const code of codes){const inputRef=userReferences[code]||null,x=await page.evaluate(async({code,inputRef})=>{const q=ShitouSelectionDataV2.getSnapshot().map.get(code),raw=await ShitouOfficialResearchHistory.load(code,{date:ShitouSelectionDataV2.getSnapshot().date,market:q.market}),prepared=await ShitouResearchIntegration.prepareStockQuery(raw),current=ShitouResearchIntegration.captureStockQuery(prepared,{activate:true}),p=current.analysis.openingPlan;
   const reference=inputRef&&inputRef.date===raw.closeDate&&inputRef.close===raw.close?inputRef:null,levels=reference?reference.values.map((price,i)=>({label:['原突破觀察價','原回檔參考價','原結構失效價'][i],price})):[],options={kind:'stock',levels},c=ShitouWaveReport.render(current.source,options),a=JSON.parse(c.dataset.waveReportAudit),marked=ShitouWaveReport.render(current.source,{...options,watermarked:true}),ma=JSON.parse(marked.dataset.waveReportAudit);const png=c.toDataURL('image/png'),markedPNG=marked.toDataURL('image/png');c.width=c.height=marked.width=marked.height=1;return {audit:a,marked:ma,png,markedPNG,plan:p,referenceSource:reference?'USER_PROVIDED_REPORT_IMAGE':'NO_LEGACY_REFERENCE_SUPPLIED',sourceBefore:JSON.stringify(raw.dailySeries),sourceAfter:JSON.stringify(current.source.dailySeries)};},{code,inputRef});
   fs.writeFileSync(path.join(out,`${mode}-${code}.png`),Buffer.from(x.png.split(',')[1],'base64'));if(mode==='before')previousStocks[code]={plan:x.plan,markers:x.audit.chart.markers,bars:x.audit.chart.ohlcvFingerprint,original:x.audit.originalLevels,entryEnabled:x.audit.beginner.entryEnabled};if(mode==='after'){assert.deepEqual(x.plan,previousStocks[code].plan,'engine plan changed');assert.deepEqual(x.audit.chart.markers,previousStocks[code].markers,'wave anchors changed');assert.deepEqual(x.audit.chart.ohlcvFingerprint,previousStocks[code].bars,'real OHLCV changed');assert.deepEqual(x.audit.originalLevels,previousStocks[code].original,'original reference changed');assert.equal(x.audit.beginner.entryEnabled,previousStocks[code].entryEnabled,'original qualification changed');}if(mode==='after'){fs.writeFileSync(path.join(out,`after-${code}-watermark.png`),Buffer.from(x.markedPNG.split(',')[1],'base64'));assert.equal(x.audit.template,'STOCK_WAVE_BEGINNER_3');assert.equal(x.audit.noCardOverflow,true);assert.equal(x.audit.beginner.reading.version,'WAVE_READING_EVIDENCE_1');assert.equal(x.audit.beginner.reading.lines.length,5);assert.equal(x.audit.beginner.dataReview.items.length,6);assert.doesNotMatch(x.audit.beginner.entryLines.join(''),/另\d+項待核對/);if(code==='4743'){assert.equal(x.audit.beginner.reason.issues.length,0);assert.equal(x.audit.beginner.entryState,'NO_TRADE');}assert.equal(x.audit.noClipping,true);assert.deepEqual([x.audit.width,x.audit.height],[1284,2778]);assert.deepEqual(x.audit.beginner,x.marked.beginner);assert.deepEqual(x.audit.chart,x.marked.chart);assert.equal(x.audit.beginner.personalStop,null);assert.equal(x.audit.beginner.planState,x.plan?.state||'DATA');assert.equal(x.audit.beginner.watch,x.plan?.watch>0&&x.audit.beginner.ready?x.plan.watch:null);assert.ok(x.audit.chart.priceAnnotations?.every(l=>l.labelTextWithin)??true);if(!x.audit.beginner.entryEnabled){assert.equal(x.audit.beginner.entryRange,null);assert.doesNotMatch(x.audit.beginner.entryLines.concat(x.audit.beginner.holdingLines).join(''),/新買風險估計用|新買防守/);}if(x.audit.chart.chartReady){const expected=x.audit.beginner.rawChartLevels.filter(l=>l.price>0).map(l=>[l.role,l.price]).sort(),actual=x.audit.chart.priceAnnotations.flatMap(l=>l.members).map(l=>[l.role,l.price]).sort();assert.deepEqual(actual,expected);}results.stocks.push({code,date:x.audit.date,close:x.audit.close,entryState:x.audit.beginner.entryState,watchRelation:x.audit.beginner.watchRelation,reason:x.audit.beginner.reason,referenceSource:x.referenceSource,originalLevels:x.audit.originalLevels,groups:x.audit.beginner.chartLevels.map(l=>({price:l.price,label:l.label,members:l.members})),chartReady:x.audit.chart.chartReady});}
   if(code==='3702'){const others=await page.evaluate(async()=>{const current=ShitouResearchIntegration.getCurrentStock(),raw=current.source,a=current.analysis,market=JSON.parse(await(await fetch('./data/index/TAIEX.json')).text()),{buildTaiexReportFromHistory}=await import('./market-worker.mjs');const mr=buildTaiexReportFromHistory({rows:market.dailySeries,dailySeries:market.dailySeries,dailySeriesMeta:market.dailySeriesMeta}),renderers=[['stock-professional',()=>renderStockProfessionalInfographicV51(raw)],['stock-simple',()=>ShitouSimpleStockReport.page(a).renderExportRegion()],['market-onepage',()=>R45_REPORT_TEST_API.buildMarketIphoneReport(mr,false).pages[0]]],all=[];for(const [name,render]of renderers){const c=render();all.push({name,png:c.toDataURL('image/png')});ShitouReportWatermark.apply(c,name.startsWith('market')?'market':'stock');all.push({name:name+'-watermark',png:c.toDataURL('image/png')});c.width=c.height=1;}return all;});if(mode==='before')previousImages=Object.fromEntries(others.map(i=>[i.name,hash(i.png)]));else for(const i of others){assert.equal(hash(i.png),previousImages[i.name],i.name+' unexpectedly changed');results.unchangedImages.push({name:i.name,sha256:hash(i.png)});}}
  }
  await page.close();
 }
 // Exercise user clicks in a fresh page after the bulk canvas comparisons.
 const page=await openStockPage('interactive');
 await page.evaluate(async()=>{
  const code='8111',snapshot=ShitouSelectionDataV2.getSnapshot(),quote=snapshot.map.get(code);
  const raw=await ShitouOfficialResearchHistory.load(code,{date:snapshot.date,market:quote.market});
  const prepared=await ShitouResearchIntegration.prepareStockQuery(raw);
  ShitouResearchIntegration.captureStockQuery(prepared,{activate:true});
  lastReportData=prepared;globalThis.shitouGetLastReportV82=()=>prepared;
  document.getElementById('stockInput').value=code;
  document.getElementById('result').style.display='block';
  ShitouWorkspaceV831.select('stock');
  window.__waveShares=[];
  Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
  Object.defineProperty(navigator,'share',{configurable:true,value:async p=>window.__waveShares.push(p.files.map(f=>({size:f.size,type:f.type,name:f.name})))});
 });
 async function downloadWave(marked){
  await openStockTools(page);
  const id=marked?'waveStockMarkedButton':'waveStockCleanButton';
  await page.locator('#'+id).click();
  try{
   await page.waitForFunction(id=>{
    const button=document.getElementById(id),img=document.getElementById('imagePreviewImg'),link=document.getElementById('imageDownloadLink');
    return button&&!button.disabled&&img?.complete&&img.naturalWidth===1284&&link?.getAttribute('href')?.startsWith('blob:');
   },id,{timeout:30000});
  }catch(error){
   const details=await page.evaluate(id=>{
    const img=document.getElementById('imagePreviewImg');
    return {status:document.getElementById('waveStockStatus')?.textContent,busy:document.getElementById(id)?.disabled,preview:document.getElementById('imagePreviewModal')?.classList.contains('show'),imageSource:!!img?.getAttribute('src'),complete:img?.complete,dimensions:[img?.naturalWidth,img?.naturalHeight],download:!!document.getElementById('imageDownloadLink')?.getAttribute('href'),notice:document.getElementById('imagePreviewNote')?.textContent};
   },id);
   throw new Error(id+' did not produce a downloadable PNG '+JSON.stringify(details),{cause:error});
  }
  const image=page.locator('#imagePreviewImg');
  assert.deepEqual(await image.evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight];}),[1284,2778]);
  const audit=await page.evaluate(()=>ShitouWaveReport.getState().audit);
  assert.equal(audit.code,'8111');
  assert.equal(audit.watermarked,marked);
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#imageDownloadLink').click()]);
  const file=path.join(out,marked?'actual-wave-marked-button-download.png':'actual-wave-button-download.png');
  await download.saveAs(file);
  return fs.readFileSync(file);
 }
 const clean=await downloadWave(false);
 for(const width of [360,390,428,768,1280]){
  await page.setViewportSize({width,height:950});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 await page.setViewportSize({width:428,height:926});
 const image=page.locator('#imagePreviewImg');
 const phone=await image.evaluate(i=>{const r=i.getBoundingClientRect();return {width:r.width,height:r.height,naturalWidth:i.naturalWidth,naturalHeight:i.naturalHeight,objectFit:getComputedStyle(i).objectFit,fullBleed:document.getElementById('imagePreviewModal').dataset.reportFullBleed};});
 assert.equal(phone.fullBleed,'true');assert.ok(Math.abs(phone.width-428)<2);assert.ok(Math.abs(phone.width/phone.height-1284/2778)<.001);assert.notEqual(phone.objectFit,'cover');
 results.iphone12ProMax=phone;
 await image.screenshot({path:path.join(out,'iphone12promax-stock-preview.png')});
 await page.locator('.image-modal-close').click();
 const marked=await downloadWave(true);
 assert.equal(clean.equals(marked),false,'watermarked PNG must differ from the clean download');
 await page.locator('#imageShareButton').click();
 await page.waitForFunction(()=>window.__waveShares.length===1);
 const [shares]=await page.evaluate(()=>window.__waveShares);
 assert.equal(shares.length,1);assert.ok(shares[0].size>1000);assert.match(shares[0].name,/浮水印/);
 results.markedShare=shares[0];
 await page.locator('.image-modal-close').click();
 await page.close();
 assert.deepEqual(results.errors,[]);results.status='PASS';fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));console.log('STOCK_WAVE_CLEAR_PASS='+JSON.stringify({status:'PASS',date:results.date,stocks:results.stocks.length,unchangedOtherImages:results.unchangedImages.length,errors:results.errors}));
 }finally{await browser?.close();}})().catch(e=>{results.status='FAIL';results.error=e.stack;fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,2));console.error(e);process.exitCode=1;});
