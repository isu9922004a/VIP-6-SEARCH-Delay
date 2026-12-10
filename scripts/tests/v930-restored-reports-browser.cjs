'use strict';
const openStockTools=require('./open-stock-tools-v939.cjs');
// Use dated repository receipts, not live/intraday data. Native LINE is mocked:
// this exercises the browser file-share handoff, not delivery in the LINE app.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),{chromium,webkit}=require('playwright-core');
const {execFileSync}=require('node:child_process');
function decodedPixels(file,width,height){
 const script='import json,sys\nfrom PIL import Image\nwith Image.open(sys.argv[1]) as im:\n im.load()\n print(json.dumps({"format":im.format,"size":list(im.size),"pixels":[list(im.convert("RGBA").getpixel(p)) for p in [(1,1),(8,8),(1,im.height//2)]]}))';
 const info=JSON.parse(execFileSync(process.env.REPORT_PYTHON||'python3',['-c',script,file],{encoding:'utf8'}));
 assert.deepEqual(info.size,[width,height],file+' encoded dimensions');
 assert.ok(info.pixels.every(p=>p[0]>=248&&p[1]>=248&&p[2]>=248&&p[3]===255),file+' encoded white background: '+JSON.stringify(info.pixels));
 return info;
}
const root=path.resolve(__dirname,'../..'),site=path.resolve(process.env.V930_REPORT_SITE_DIR||root),out=path.resolve(process.argv[2]||'/tmp/v930-restored-reports');
fs.mkdirSync(out,{recursive:true});
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
(async()=>{
 const results=[],errors=[],server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost'),p=path.resolve(site,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
  if(!p.startsWith(site+path.sep)){res.writeHead(403);return res.end();}
  fs.readFile(p,(e,b)=>{if(e){res.writeHead(404);return res.end();}res.setHeader('Content-Type',mime[path.extname(p)]||'application/octet-stream');res.end(b);});
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base=process.env.V930_REPORT_LIVE_URL||'http://127.0.0.1:'+server.address().port+'/',origin=new URL(base).origin;
 const useWebkit=process.env.REPORT_BROWSER==='webkit',browser=await(useWebkit?webkit:chromium).launch(useWebkit?{headless:true}:{executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',headless:true,args:['--no-sandbox']}).catch(async error=>{await new Promise(r=>server.close(r));throw error;});
 async function setup(mobile,url,{date='2026-11-17',indexFixture='taiex-20261117-v913.json',stockCode='5013',stockDate='2026-11-17'}={}){
  const page=await browser.newPage({viewport:mobile?{width:428,height:926}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?3:1,acceptDownloads:true});
  page.on('pageerror',e=>errors.push(e.stack||e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.route('**/data/index/TAIEX.json*',r=>r.fulfill({path:path.join(root,'scripts/fixtures',indexFixture),contentType:'application/json'}));
  await page.route('**/data/research/'+stockDate+'/'+stockCode+'.json*',r=>r.fulfill({path:path.join(root,'data/research',stockDate,stockCode+'.json'),contentType:'application/json'}));
  await page.addInitScript(()=>{
   globalThis.reportShareCalls=[];
   Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
   Object.defineProperty(navigator,'share',{configurable:true,value:async r=>reportShareCalls.push({keys:Object.keys(r),active:navigator.userActivation.isActive,files:r.files.map(f=>({type:f.type,size:f.size,name:f.name}))})});
  });
  await page.clock.setFixedTime(new Date(date+'T16:40:00+08:00'));
  const destination=new URL(url,base);if(process.env.V930_REPORT_LIVE_URL)destination.searchParams.set('verify',Date.now());await page.goto(destination.href,{waitUntil:'load'});
  const release=require('../../version-v50.js').displayCode;
  const display=await page.evaluate(()=>({version:ShitouReleaseV50.displayCode,theme:ShitouMarioTheme.VERSION,title:document.title,badge:document.querySelector('.version-pill, header .tag')?.textContent}));
  assert.equal(display.version,release);
  assert.equal(display.theme,release);
  if (url === 'market-outlook.html') {
   assert.equal(display.title,'石頭少爺Agent V9.46｜獨立大盤分析');
   assert.equal(display.badge,'V9.46');
  } else {
   assert.ok(display.title.includes(release),display.title);
   assert.ok(display.badge?.includes(release),display.badge);
  }
  return page;
 }
 async function legacyShareControls(page){
  // Synthetic canvas only tests the legacy DOM migration, never market data.
  const result=await page.evaluate(async()=>{
   const share=ShitouImageShareV1,modal=share.mount(),card=modal.querySelector('.image-modal-card');
   share.clear();
   const footer=modal.querySelector('.image-modal-footer'),actions=modal.querySelector('.image-modal-actions');
   if(!footer||!actions)throw Error('legacy share fixture missing actions');
   card.append(actions);footer.remove();
   document.getElementById('lineSharePreview')?.remove();
   // Legacy layout has a partial controls panel but no segment buttons.
   const stale=document.createElement('div');stale.id='lineSharePanel';card.append(stale);
   const c=document.createElement('canvas');c.width=1284;c.height=2778;c.dataset.kachiNative='1';c.dataset.shareAsSingleImage='true';
   const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
   const first=await share.prepare(c,{filename:'legacy-control-regression.png'});
   const second=await share.prepare(c,{filename:'legacy-control-regression.png'});
   const ids=['lineSharePanel','lineSharePrev','lineShareNext','lineShareSave','lineShareImg','lineShareStatus'];
   const ready=ids.every(id=>document.querySelectorAll('#'+id).length===1);
   const value={first:first?.files?.length||0,second:second?.files?.length||0,ready,footer:!!modal.querySelector('.image-modal-footer'),enabled:!document.getElementById('imageShareButton').disabled};
   share.clear();value.cleared=share.getState()===null;c.width=c.height=1;return value;
  });
  assert.deepEqual(result,{first:1,second:1,ready:true,footer:true,enabled:true,cleared:true});
  assert.deepEqual(errors,[],'legacy share control regression');
  console.log('V930_LEGACY_SHARE_CONTROLS_PASS '+JSON.stringify(result));
 }
 async function layout(page,buttons){const original=page.viewportSize();for(const width of [375,390,428,768,1440]){await page.setViewportSize({width,height:original.height});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);for(const id of buttons){assert.equal(await page.locator(id).isVisible(),true);assert.match(await page.locator(id).innerText(),/^(生命線圖片報告|神奇K線圖片報告)$/);}}await page.setViewportSize(original);}
 async function check(page,label,button,expectedAudit,expectedTitle){
  await page.locator(button).click();
  await page.waitForFunction(()=>{const i=document.getElementById('imagePreviewImg'),a=document.getElementById('imageDownloadLink'),s=document.getElementById('imageShareButton');return i?.complete&&i.naturalWidth===1284&&i.naturalHeight>0&&a?.getAttribute('href')?.startsWith('blob:')&&!s?.disabled&&ShitouImageShareV1.getState()?.files?.length>0;},null,{timeout:45000});
  const info=await page.evaluate(key=>{const viewer=ShitouLifeViewer94.getState(),page=viewer.pages[viewer.index],audit=JSON.parse(page.dataset[key]);return {audit,width:document.getElementById('imagePreviewImg').naturalWidth,height:document.getElementById('imagePreviewImg').naturalHeight,title:document.getElementById('imagePreviewTitle').textContent,footer:!!document.querySelector('#imagePreviewModal .image-modal-footer'),bounds:['imageDownloadLink','imageShareButton'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};}),viewport:{w:innerWidth,h:innerHeight},pages:viewer.pages.length,index:viewer.index,allPages:viewer.pages.map(p=>({title:p.title,filename:p.filename,width:p.width,height:p.height,magic:!!p.dataset?.heikinAshiAudit,tech:!!p.dataset?.v936StructureAudit})),structure:page.dataset.lifelineStructure936?JSON.parse(page.dataset.lifelineStructure936).result:audit.technicalStructure?.result,appendix:viewer.pages[4]?.dataset?.v936StructureAudit?JSON.parse(viewer.pages[4].dataset.v936StructureAudit):null};},expectedAudit);
  assert.ok(info.audit,label+' missing report audit');if(expectedAudit==='heikinAshiAudit'){assert.equal(info.audit.version,'HEIKIN_ASHI_LIFE_V921');assert.equal(info.audit.pageType,'HEIKIN_ASHI_APPENDIX');assert.equal(info.audit.realPriceOnly,true);assert.equal(info.audit.affectsEligibility,false);assert.equal(info.audit.affectsRanking,false);assert.equal(info.index,3);assert.equal(info.audit.page,4);assert.equal(info.audit.pages,4);}const added=info.allPages.filter(p=>p.tech).length;assert.ok(added<=1);assert.equal(info.pages,4+added,label+' must preserve four original report pages');if(added){assert.equal(info.allPages[4].tech,true);assert.ok(info.structure,label+' missing audited chart result');assert.equal(info.structure.asOf,info.appendix.asOf,label+' chart and table dates differ');assert.equal(info.structure.lifeLine,info.appendix.originalK3,label+' chart and table K3 differ');assert.equal(info.structure.version,info.appendix.schema,label+' chart and table engine versions differ');}assert.equal(info.allPages.filter(p=>p.magic).length,1);assert.equal(info.allPages[3].magic,true);assert.equal(new Set(info.allPages.map(p=>p.filename)).size,info.pages);assert.match(info.title,expectedTitle);assert.equal(info.footer,true);
  // Reference reports: the index and stock must keep distinct page-one content.
  if(expectedAudit!=='heikinAshiAudit'&&info.index===0){
   const drawn=await page.evaluate(()=>{const p=ShitouLifeViewer94.getState().pages[0],proto=CanvasRenderingContext2D.prototype,original=proto.fillText,lines=[];proto.fillText=function(t,...args){lines.push(String(t));return original.call(this,t,...args);};try{const c=p.renderExportRegion();c.width=c.height=1;return lines;}finally{proto.fillText=original;}});
   const expected=expectedAudit==='marketLifeAudit'?['大盤目前趨勢','K3 生命線事件','多日風險階段','原始K3生命線','距離生命線','生命線角色','短期均線','反彈觀察','成交股數']:['目前狀況','重要訊號','新手提醒','短線5日均價','已確認歷史壓力','目前方向','走勢依據','反彈先看哪裡','成交量'];
   for(const t of expected)assert.ok(drawn.some(x=>x.includes(t)),label+' missing rendered label '+t);
   if(expectedAudit==='marketLifeAudit'){
    const p=info.audit.firstPageContent,r=info.audit.marketRisk,m=info.audit.model;
    assert.ok(p&&r);
    assert.equal(p.cards[2].label,'短線風險（第 '+r.risk.level+' 級）');
    assert.equal(p.cards[2].value,r.risk.label);
    assert.deepEqual(p.scenarios,r.scenarios);
    assert.deepEqual(p.scenarios.map(s=>s.title),['轉強嘗試','震盪待確認','弱勢延續']);
    assert.equal(p.scenarios.filter(s=>s.active).length,1);
    assert.equal(p.scenarios.find(s=>s.active).id,r.activeScenario);
    assert.ok(drawn.some(x=>x.includes('情境 '+r.activeScenario)&&x.includes('【目前】')));
    assert.ok(p.summary.includes('主要情境 '+r.activeScenario));
    assert.equal(p.metrics[1].value,Number.isFinite(m.line)?m.line.toFixed(2):'資料不足');
    if(!info.audit.volumeConfirmationAllowed)assert.ok(drawn.some(x=>x.includes('不使用量比')));
   }else{
    assert.deepEqual(info.audit.model.observation.scenarios.map(s=>s.title),['開始變好','還不確定','繼續變弱']);
    for(const t of ['情境 A','情境 B','情境 C'])assert.ok(drawn.some(x=>x.includes(t)));
   }
   if(label.startsWith('v937-')){
    const layout=await page.evaluate(()=>{
     const rendered=ShitouLifeViewer94.getState().pages[0].renderExportRegion();
     const result=JSON.parse(rendered.dataset.lifelineChart937);
     const latest=result.levels.find(l=>l.key==='latest');
     result.badgePixel=latest?Array.from(rendered.getContext('2d').getImageData(result.railRight-3,Math.round(latest.labelY)+11,1,1).data):null;
     rendered.width=rendered.height=1;return result;
    });
    fs.writeFileSync(path.join(out,label+'-layout.json'),JSON.stringify(layout,null,2));
    assert.ok(layout.railRight<layout.axisX);
    const plot=layout.plot;
    assert.ok(plot.h>700===!layout.volumeVerified);
    const sorted=layout.levels.slice().sort((a,b)=>a.labelY-b.labelY);
    sorted.slice(1).forEach((l,i)=>assert.ok(l.labelY-sorted[i].labelY>=Math.ceil(plot.h*.028)-.001));
    const close=layout.levels.find(l=>l.key==='latest');
    assert.ok(close&&/^[0-9,]+(?:\.[0-9]+)?$/.test(close.text));
    assert.ok(drawn.includes(close.text),'latest price must be drawn in full, not truncated');
    const font=layout.typography;
    assert.ok(font.latestWidth.required<=font.latestWidth.available);
    assert.deepEqual(font.closeBadge,{background:'#FFF1C2',foreground:'#624100',outline:'#94670B'});
    assert.deepEqual(layout.badgePixel,[255,241,194,255],'exported PNG canvas needs a light gold close badge');
    assert.equal(font.legend.length,layout.levels.length-1);
    for(const label of font.legend){
     assert.equal(label.fontSize,27);
     assert.ok(drawn.includes(label.text)&&!label.text.includes('…'));
     assert.ok(label.x+label.w<=1245&&label.y+27<=plot.y-30);
    }
    assert.ok(new Set(font.legend.map(l=>l.y)).size<=2);
    if(expectedAudit==='marketLifeAudit'){
     assert.equal(close.text,'40,963.46');
     assert.equal(new Set(font.legend.map(l=>l.y)).size,2);
    }
    assert.equal(layout.levels.filter(l=>l.key!=='latest'&&/[,\d]/.test(l.text)&&!/^10日[高低]$/.test(l.text)).length,0);
    assert.ok(layout.candles.some(l=>/^K[0-3]$/.test(l.text)));
    assert.equal(layout.extrema.length,2);
    if(expectedAudit==='marketLifeAudit'){
     assert.ok(drawn.includes('收盤 40,963.46 點'));
     assert.ok(drawn.some(s=>s.includes('10,774,189,769 股')&&s.includes('量比')));
     assert.equal(layout.volumeVerified,true);
    }else{
     assert.equal(layout.volumeVerified,true);
     assert.ok(drawn.some(s=>s.includes('28,456 張')&&s.includes('量比')));
    }
   }
   if(label.startsWith('reference-')){
    const m=info.audit.model,market=expectedAudit==='marketLifeAudit';
    const expected=market?{date:'2026-11-20',code:'TAIEX',close:36033.29,line:41930.03,ma:[39157.46,41118.50,42719.57,45710.92],high:44525.24,low:35738.68}:{date:'2026-11-24',code:'2471',close:60.60,line:59.60,ma:[60.62,64.73,58.20,53.29],high:78.20,low:53.70};
    assert.equal(m.date,expected.date);assert.equal(String(m.code),expected.code);
    const equalPrice=(value,wanted,field)=>assert.ok(Number.isFinite(value)&&Math.abs(value-wanted)<0.006,label+' '+field+' expected '+wanted+' received '+value);
    equalPrice(m.close,expected.close,'close');equalPrice(m.line,expected.line,'K3');
    [5,10,20,60].forEach((n,i)=>equalPrice(m.ma[n],expected.ma[i],'MA'+n));
    equalPrice(m.range.high,expected.high,'10-day high');equalPrice(m.range.low,expected.low,'10-day low');
    for(const value of [expected.close,expected.ma[0],expected.high,expected.low])assert.ok(drawn.some(x=>x.replaceAll(',','').includes(String(value))),label+' missing actual Canvas value '+value);
    if(market){assert.equal(info.audit.marketRisk.activeScenario,'C');assert.equal(info.audit.marketRisk.risk.level,3);}
    else{assert.equal(m.observation.signal,'已重新站回重要價位');equalPrice(m.observation.shortTerm.historicalResistance,66,'historical resistance');}
    fs.writeFileSync(path.join(out,label+'-audit.json'),JSON.stringify(info.audit,null,2));
    console.log('EXACT_REFERENCE_REPLAY_PASS '+label+' '+JSON.stringify(expected));
   }
   console.log('REFERENCE_PAGE_ONE_CONTENT_PASS '+label);
  }
  assert.ok(info.bounds.every(r=>r.x>=-1&&r.y>=-1&&r.right<=info.viewport.w+1&&r.bottom<=info.viewport.h+1&&r.width>0&&r.height>0),JSON.stringify(info.bounds));
  // The preview and download must refer to the same encoded PNG. Decode
  // the actual bytes independently of WebKit's canvas drawImage readback.
  assert.equal(await page.evaluate(()=>{const i=document.getElementById('imagePreviewImg'),a=document.getElementById('imageDownloadLink');return i.currentSrc===a.href&&i.src===a.href;}),true,label+' preview/download identity');
  const download=page.waitForEvent('download');await page.locator('#imageDownloadLink').click();const d=await download;
  const file=path.join(out,label+'.png');await d.saveAs(file);const bytes=fs.readFileSync(file);
  assert.equal(bytes.subarray(1,4).toString(),'PNG');assert.equal(bytes.readUInt32BE(16),info.width);assert.equal(bytes.readUInt32BE(20),info.height);assert.ok(bytes.length>15000);
  const png=decodedPixels(file,info.width,info.height);assert.equal(png.format,'PNG');
  const shareFile=await page.evaluate(async()=>{
   const s=ShitouImageShareV1.getState(),f=s.files[s.index],bytes=new Uint8Array(await f.arrayBuffer());
   let binary='';for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
   return {type:f.type,size:f.size,base64:btoa(binary)};
  });
  assert.ok(['image/jpeg','image/png'].includes(shareFile.type));
  const shareBytes=Buffer.from(shareFile.base64,'base64');assert.equal(shareBytes.length,shareFile.size);
  const sharePath=path.join(out,label+'-share.'+(shareFile.type==='image/jpeg'?'jpg':'png'));fs.writeFileSync(sharePath,shareBytes);
  const jpeg=decodedPixels(sharePath,info.width,info.height);assert.equal(jpeg.format,shareFile.type==='image/jpeg'?'JPEG':'PNG');
  const n=await page.evaluate(()=>reportShareCalls.length);await page.locator('#imageShareButton').click();const calls=await page.evaluate(()=>reportShareCalls);
  assert.equal(calls.length,n+1);assert.equal(calls.at(-1).active,true);assert.deepEqual(calls.at(-1).keys,['files']);assert.ok(calls.at(-1).files.every(f=>['image/jpeg','image/png'].includes(f.type)&&f.size>0));assert.equal(calls.at(-1).files[0].size,shareFile.size);assert.equal(calls.at(-1).files[0].type,shareFile.type);
  await page.screenshot({path:path.join(out,label+'-preview.png')});
  if(info.pages>1){const jump=info.index===3?'#life94Prev':'#life94Next',target=info.index===3?2:1;await page.locator(jump).click();await page.waitForFunction(target=>ShitouLifeViewer94.getState()?.index===target&&!document.getElementById('life94Prev').disabled&&!document.getElementById('imageShareButton').disabled&&document.getElementById('imageDownloadLink').getAttribute('href')?.startsWith('blob:'),target);assert.equal(await page.locator('#imageShareButton').isDisabled(),false);const zipDownload=page.waitForEvent('download');await page.locator('#life94Zip').click();const z=await zipDownload;const zipFile=path.join(out,label+'-all.zip');await z.saveAs(zipFile);const zb=fs.readFileSync(zipFile);assert.equal(zb.readUInt32LE(0),0x04034b50);assert.equal(zb.readUInt32LE(zb.length-22),0x06054b50);assert.equal(zb.readUInt16LE(zb.length-12),info.pages);}
  await page.locator('#imagePreviewModal .image-modal-close').click();
  await page.waitForFunction(()=>!document.getElementById('imagePreviewModal')?.classList.contains('show'));
  assert.equal(await page.evaluate(()=>ShitouImageShareV1.getState()),null);
  assert.deepEqual(errors,[],label+' unexpected page exception');
  results.push({label,width:info.width,height:info.height,pages:info.pages,downloadBytes:bytes.length,shareHandoff:true,footerVisible:true,whiteOuterPixels:png.pixels,shareOuterPixels:jpeg.pixels,shareBytes:shareFile.size});
 }
 try{
  for(const mobile of [true,false]){
   const label=mobile?'iphone-size':'desktop',page=await setup(mobile,'index.html');
   await page.evaluate(async()=>{
    const r=await fetch('./data/research/2026-11-17/5013.json');if(!r.ok)throw Error('Missing dated stock receipt');
    const raw=await r.json();ShitouWorkspaceV831.select('stock');ShitouResearchIntegration.clearStockQuery();
    globalThis.shitouGetLastReportV82=()=>raw;document.getElementById('stockInput').value='5013';
    ShitouResearchIntegration.captureStockQuery(raw);ShitouResearchIntegration.mountStock(raw);document.getElementById('result').style.display='block';ShitouWorkspaceV831.renderSummary();
   });
   await openStockTools(page);
   await layout(page,['#stockLifeReportButton','#stockMagicKlineReportButton']);
   await check(page,label+'-stock-life','#stockLifeReportButton','life98Audit',/個股生命線/);
   await check(page,label+'-magic-kline','#stockMagicKlineReportButton','heikinAshiAudit',/神奇K線/);
   await page.evaluate(()=>ShitouWorkspaceV831.select('market'));
   await layout(page,['#marketLifeReportButton','#marketMagicKlineReportButton']);
   await check(page,label+'-market-life','#marketLifeReportButton','marketLifeAudit',/大盤生命線/);
   await check(page,label+'-market-magic','#marketMagicKlineReportButton','heikinAshiAudit',/神奇K線/);
   await page.close();
  }
  const legacy=await setup(true,'index.html');await legacyShareControls(legacy);await legacy.close();
  const independent=await setup(true,'market-outlook.html');
  await layout(independent,['#marketLifeReportButton','#marketMagicKlineReportButton']);
  await check(independent,'independent-market-life','#marketLifeReportButton','marketLifeAudit',/大盤生命線/);
  await check(independent,'independent-market-magic','#marketMagicKlineReportButton','heikinAshiAudit',/神奇K線/);
  await independent.close();
  // Exact user reference dates. Historical receipts are preserved verbatim; no
  // future candles, fabricated prices, or replacement of the production renderer.
  const historicalMarket=await setup(true,'index.html',{date:'2026-11-20',indexFixture:'taiex-20261120-reference-v914.json'});
  await historicalMarket.evaluate(()=>ShitouWorkspaceV831.select('market'));
  await check(historicalMarket,'reference-taiex-20261120','#marketLifeReportButton','marketLifeAudit',/大盤生命線/);
  await historicalMarket.close();
  const historicalStock=await setup(true,'index.html',{date:'2026-11-24',stockCode:'2471',stockDate:'2026-11-24'});
  await historicalStock.evaluate(async()=>{
   const r=await fetch('./data/research/2026-11-24/2471.json');if(!r.ok)throw Error('Missing dated 2471 receipt');
   const raw=await r.json();ShitouWorkspaceV831.select('stock');ShitouResearchIntegration.clearStockQuery();
   globalThis.shitouGetLastReportV82=()=>raw;document.getElementById('stockInput').value='2471';
   ShitouResearchIntegration.captureStockQuery(raw);ShitouResearchIntegration.mountStock(raw);document.getElementById('result').style.display='block';ShitouWorkspaceV831.renderSummary();
  });
  await openStockTools(historicalStock);
  await check(historicalStock,'reference-2471-20261124','#stockLifeReportButton','life98Audit',/個股生命線/);
  await historicalStock.close();
  if(['V9.37','V9.38','V9.39','V9.40','V9.41','V9.42','V9.43','V9.45'].includes(require('../../version-v50.js').displayCode)){
   // Use the finalized 12/4 TAIEX receipt with official FMTQIK share checks (blob 3440c8aeff16).
   const p=await setup(true,'index.html',{date:'2026-12-04',indexFixture:'taiex-20261204-official-v937.json',stockCode:'2330',stockDate:'2026-12-04'});
   await p.evaluate(async()=>{
    const response=await fetch('./data/research/2026-12-04/2330.json');if(!response.ok)throw Error('fixture missing');
    const raw=await response.json();ShitouWorkspaceV831.select('stock');ShitouResearchIntegration.clearStockQuery();
    globalThis.shitouGetLastReportV82=()=>raw;document.getElementById('stockInput').value='2330';
    ShitouResearchIntegration.captureStockQuery(raw);ShitouResearchIntegration.mountStock(raw);
    document.getElementById('result').style.display='block';ShitouWorkspaceV831.renderSummary();
   });
   await openStockTools(p);
   const settings=p.locator('#stockTechnicalLabels936');
   await settings.click();
   const mode=p.locator('#stockTechnicalPanel936 select');
   await mode.selectOption('full');
   await check(p,'v937-stock-twse-2330','#stockLifeReportButton','life98Audit',/個股生命線/);
   assert.equal(results.at(-1).pages,5,'12/4 stock launch must include the technical appendix');
   await p.reload({waitUntil:'load'});
   assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('shitou.lifeline.technical-labels.v936')).mode),'full');
   await p.evaluate(()=>ShitouWorkspaceV831.select('market'));
   await check(p,'v937-market-taiex','#marketLifeReportButton','marketLifeAudit',/大盤生命線/);
   assert.equal(results.at(-1).pages,5,'12/4 market launch must include the technical appendix');
   await p.close();
  }
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({status:'PASS',browser:useWebkit?'webkit':'chromium',site:base,packaged:fs.existsSync(path.join(site,'frontend-v924-manifest.json')),physicalIPhone:false,realLINEApp:false,errors,results},null,2));
  console.log('V930_RESTORED_REPORTS_PASS '+JSON.stringify(results));
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
