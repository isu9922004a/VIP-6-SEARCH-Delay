'use strict';
// Exercise the real stock query workspace, marker toggle and exported life-line
// canvas using the dated official archive and matching price-window release.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto'),{chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..'),base='https://lifeline-signal.test';
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};
const manifest=require('../../data/research/manifest.json');
const release=require('../../data/price-check/latest.json');
const build=require('../build-frontend-v924.cjs').build;
const out=process.argv[2];
(async()=>{
 // This real-release browser acceptance test is tied to the archived date that
 // exhibits both WAIT and SHORT. The pure fixture tests are date independent.
 if(manifest.date!=='2026-12-24'||release.date!==manifest.date){console.log('LIFELINE_SIGNAL_BROWSER: 12/24 release rotated; real-release test not applicable');return;}
 const stage=build(fs.readFileSync(path.join(root,'index.html'),'utf8'),{deferFuture:true});
 const generated=new Map(stage.files.map(x=>['/'+x.name,x.content]));
 assert.match(stage.html,/strategy-extensions-v1.js\?v=V9.64-COURSE1-ATR1-LIFE1/);
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
 try{
 for(const [code,state] of [['2385','WAIT'],['1416','SHORT']]){
  const record=manifest.stocks[code],file=path.join(root,'data/research',record.path);
  const bytes=fs.readFileSync(file);assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256);
  const raw=JSON.parse(bytes),page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(manifest.date+'T11:00:00Z'));
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==base)return route.abort();
   if(u.pathname==='/'||u.pathname==='/index.html')return route.fulfill({contentType:'text/html',body:stage.html});
   if(generated.has(u.pathname))return route.fulfill({contentType:types[path.extname(u.pathname)],body:generated.get(u.pathname)});
   const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
   if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({contentType:types[path.extname(f)]||'application/octet-stream',body:fs.readFileSync(f)});
  });
  await page.goto(base,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.ShitouResearchIntegration&&globalThis.ShitouOfficialResearchHistory&&
    document.getElementById('stockChartHostV939'),null,{timeout:30000});
  await page.evaluate(async({code,date,market})=>{
   const raw=await ShitouOfficialResearchHistory.load(code,{date,market});
   ShitouWorkspaceV831.select('stock');
   globalThis.shitouGetLastReportV82=()=>raw;
   document.getElementById('stockInput').value=code;
   ShitouResearchIntegration.captureStockQuery(raw);ShitouResearchIntegration.mountStock(raw);
   document.getElementById('result').style.display='block';ShitouWorkspaceV831.renderSummary();
  },{code,date:manifest.date,market:raw.market});
  const note=page.locator('.stock939-lifeline-notice[data-life-line-state="'+state+'"]');
  await note.waitFor({timeout:25000});
  const chart=page.locator('[data-stock939-chart="ready"]'),marker=chart.locator('rect[data-lifeline-marker-date]');
  assert.equal(await marker.count(),1);assert.equal(await marker.getAttribute('data-lifeline-marker-date'),manifest.date);
  await chart.locator('text[data-lifeline-marker-date]').click();assert.match(await chart.locator('.stock939-bar-detail').innerText(),new RegExp(state==='WAIT'?'等待確認':'轉空警戒'));
  assert.equal(await chart.locator('[data-range="30"]').getAttribute('aria-pressed'),'true');
  const toggle=chart.locator('.stock939-lifeline-toggle');await toggle.click();assert.equal(await marker.count(),0);
  await toggle.click();assert.equal(await marker.count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'mobile overflow');
  if(out){fs.mkdirSync(out,{recursive:true});await chart.screenshot({path:path.join(out,code+'-chart.png')});}
  const tools=page.locator('#stockToolsMoreV939');if(await tools.count()&&await tools.getAttribute('open')===null)await tools.locator('summary').click();
  await page.locator('#stockLifeReportButton').click();
  await page.waitForFunction(()=>document.getElementById('imagePreviewImg')?.naturalWidth===1284&&
    ShitouLifeViewer94.getState()?.pages?.length>=4,null,{timeout:45000});
  const drawn=await page.evaluate(save=>{
   const p=ShitouLifeViewer94.getState().pages[0],canvas=p.renderExportRegion();
   const marker=JSON.parse(canvas.dataset.lifeLineMarkerV1||'null'),audit=JSON.parse(canvas.dataset.life94Audit);
   const layout=JSON.parse(canvas.dataset.lifelineChart937||'null');
   const info={marker,model:audit.model,layout,canvas:save?canvas.toDataURL('image/png'):null};
   canvas.width=canvas.height=1;return info;
  },!!out);
  assert.equal(drawn.marker?.state,state);assert.equal(drawn.marker.date,manifest.date);
  assert.equal(drawn.marker.code,code);assert.equal(drawn.marker.close,raw.close);
  assert.equal(drawn.marker.price,drawn.model.line);assert.ok(drawn.marker.reason);
  const box=drawn.marker.box;assert.ok(box&&box.w>0&&box.h>0);
  for(const original of [...(drawn.layout?.candles||[]),...(drawn.layout?.events||[]),...(drawn.layout?.extrema||[])])
   assert.ok(!(box.x<original.x+original.w&&box.x+box.w>original.x&&box.y<original.y+original.h&&box.y+box.h>original.y),'new badge overlaps existing original annotation');
  if(out)fs.writeFileSync(path.join(out,code+'-report.png'),Buffer.from(drawn.canvas.split(',')[1],'base64'));
  console.log('LIFELINE_SIGNAL_BROWSER_PASS',code,state,drawn.marker.price);
  assert.deepEqual(errors,[]);await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
