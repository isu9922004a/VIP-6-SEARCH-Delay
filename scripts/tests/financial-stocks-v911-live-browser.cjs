'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const base=process.env.RESEARCH_BROWSER_ORIGIN;
assert.ok(base,'Set RESEARCH_BROWSER_ORIGIN');
const candidate=new URL(base).hostname==='127.0.0.1';
assert.ok(candidate||new URL(base).protocol==='https:','Expected HTTPS or a loopback candidate');
const dir=path.resolve(process.argv[2]||'/tmp/v911-financial-live');fs.mkdirSync(dir,{recursive:true});
const url=p=>new URL(p,base.endsWith('/')?base:base+'/').toString();
async function published(p){
 const r=await fetch(url(p),{headers:{Accept:'application/json','Cache-Control':'no-cache'}});
 assert.equal(r.status,200,'Published file must exist: '+p);
 assert.match(r.headers.get('content-type')||'',/json/i,'Must be JSON: '+p);
 return r.json();
}
(async()=>{
 const manifest=await published('data/research/manifest.json');
 assert.equal(manifest.verified,true);assert.match(manifest.date,/^\d{4}-\d{2}-\d{2}$/);
 const inputs=[];
 for(const code of ['2881','2882','2891','5880','8099']){
  const e=manifest.stocks?.[code];
  assert.ok(e?.path?.startsWith(manifest.date+'/'),'Missing current official file: '+code);
  const raw=await published('data/research/'+e.path);
  assert.equal(raw.stock,code);assert.equal(raw.market,e.market);
  assert.equal(raw.closeDate,manifest.date);assert.equal(raw.marketDate,manifest.date);
  assert.equal(raw.completed,true);assert.equal(raw.isComplete,true);assert.equal(raw.volumeUnit,'shares');
  assert.ok(raw.dailySeries?.length>=63,code+' has incomplete history');
  assert.equal(raw.dailySeries.at(-1).date,manifest.date);assert.equal(raw.dailySeries.at(-1).close,raw.close);
  inputs.push({code,raw});
 }
 let browser;
 const rows=[],errors=[];
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:428,height:926},isMobile:true,hasTouch:true,deviceScaleFactor:3});
  page.on('pageerror',e=>errors.push(e.message));
  const snapshot=candidate?await published('data/market/latest.json'):null;
  const edition=candidate?require('../../version-v50.js').displayCode:await require('./expected-live-release.cjs')();
  if(candidate)await page.clock.setFixedTime(new Date(manifest.date+'T11:00:00Z'));
  const fullRequests=new Map();
  await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin===new URL(base).origin)return r.continue();
   if(!candidate)return r.continue();
   const reply=(data,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
   if(u.hostname==='vip-6-stock-api.liu060703.workers.dev'&&u.searchParams.has('stock')&&!u.searchParams.has('assistant')){
    const code=u.searchParams.get('stock');fullRequests.set(code,(fullRequests.get(code)||0)+1);
    return reply({error_code:1102,title:'Worker exceeded resource limits'},503);
   }
   if(u.hostname==='vip-6-market-api.liu060703.workers.dev'&&u.searchParams.get('market')==='ALL_STOCKS'){
    const date=manifest.date;
    return reply({type:'MARKET_SCAN_SNAPSHOT',mode:'ALL_STOCKS',rows:snapshot.rows,exclusionStatus:snapshot.exclusionStatus,
     meta:{total:snapshot.rows.length,targetTradeDate:date,completedTradeDate:date,expectedTradeDate:date,twseQuoteDate:date,tpexQuoteDate:date,
      marketCoverageReady:true,snapshotTimelinessReady:true,industryCoverageReady:true,snapshotContentSha256:snapshot.contentSha256}});
   }
   return r.abort();
  });
  await page.goto(url('index.html'),{waitUntil:'load'});
  assert.equal(await page.evaluate(()=>ShitouReleaseV50.displayCode),edition);
  await page.locator('#mobileBottomDockV90 [data-mdock="stock"]').click();
  for(const {code,raw} of inputs){
   await page.locator('#stockInput').fill(code);
   await page.locator('#searchButton').click();
   await page.waitForFunction(({code,date})=>{
    const research=ShitouResearchIntegration.getCurrentStock();
    return research?.analysis.code===code&&research.analysis.date===date;
   },{code,date:manifest.date});
   if(candidate)assert.equal(fullRequests.get(code),1,'official archive should prevent a duplicate Worker request');
   await page.locator('#stockLifeReportButton').click();
   await page.waitForFunction(()=>document.getElementById('imagePreviewModal').classList.contains('show')&&document.getElementById('life94Status')?.textContent.includes('備妥'));
   const pages=await page.evaluate(async()=>{
    const out=[];
    for(const item of ShitouLifeViewer94.getState().pages){
     const audit=JSON.parse(item.dataset.life98Audit),canvas=item.renderExportRegion();
     const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
     if(!blob)throw Error('PNG encode returned null');
     const buffer=await blob.arrayBuffer(),view=new DataView(buffer);
     out.push({audit,bytes:blob.size,width:view.getUint32(16),height:view.getUint32(20)});
     canvas.width=canvas.height=1;
    }
    return out;
   });
   // V9.20 retains the original two pages, at least one risk appendix and one separate Heikin-Ashi page.
   assert.ok(pages.length>=4,code+' requires original life pages, risk explanation and Heikin-Ashi');
   let riskPages=0,heikinPages=0;
   for(const [index,p] of pages.entries()){
    if(index<2){
     assert.equal(p.audit.model.code,code);assert.equal(p.audit.model.date,manifest.date);
     assert.equal(p.audit.model.close,raw.close);
    }else if(p.audit.pageType==='HEIKIN_ASHI_APPENDIX'){
     heikinPages++;
     assert.equal(index,pages.length-1,code+' Heikin-Ashi must be the final page');
     assert.equal(p.audit.model.code,code);assert.equal(p.audit.model.date,manifest.date);
     assert.equal(p.audit.model.close,raw.close);assert.equal(p.audit.researchOnly,true);
     assert.equal(p.audit.source,'VERIFIED_LIFELINE_COMPLETED_OHLC');
     assert.ok(p.audit.signal,code+' Heikin-Ashi must include the computed signal');
    }else{
     riskPages++;
     assert.equal(p.audit.code,code);assert.equal(p.audit.date,manifest.date);
     assert.equal(p.audit.close,raw.close);assert.equal(p.audit.researchOnly,true);
     assert.ok(p.audit.explanationStatus,code+' risk appendix must have audit status');
    }
    assert.equal(p.width,1284);assert.equal(p.height,2778);
    assert.ok(p.bytes>15000);assert.equal(p.audit.affectsEligibility,false);
    assert.equal(p.audit.affectsRanking,false);
   }
   assert.ok(riskPages>=1,code+' must retain a risk appendix');
   assert.equal(heikinPages,1,code+' must have exactly one Heikin-Ashi appendix');
   rows.push({code,date:manifest.date,close:raw.close,pages:pages.length,status:'PASS'});
   await page.evaluate(()=>closeInfographicPreviewV3328());
  }
  assert.deepEqual(errors,[],'Live browser script errors');
  fs.writeFileSync(path.join(dir,'results.json'),JSON.stringify({date:manifest.date,site:base,candidate,rows,errors},null,2));
  console.log('V911_FINANCIAL_LIVE_PAGES_PASS '+rows.length+' stocks with all audited PNG pages');
 }finally{await browser?.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
