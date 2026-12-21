'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto');
const {chromium,webkit}=require('playwright-core');
const {stampRelease}=require('../build-frontend-v924.cjs');
const root=path.resolve(__dirname,'../..');
const compareCore=process.env.V932_COMPARE_DIRECT_CORE==='1';
const currentReplay=process.env.V932_CURRENT_ARCHIVE_REPLAY==='1';
// Immutable official blobs from 23f71242a. Use a session with complete
// classifications; the live comparison (explicit opt-in) continues using live data.
const knownFiles={
 "data/market/latest.json": "scripts/fixtures/v932-official-session-20261216/market.json",
 "data/research/manifest.json": "scripts/fixtures/v932-official-session-20261216/manifest.json",
 "data/index/TAIEX.json": "scripts/fixtures/v932-official-session-20261216/taiwan-index.json",
 "data/market/research-calendar.json": "scripts/fixtures/v932-official-session-20261216/calendar.json",
 "data/nextday-daytrade/latest.json": "scripts/fixtures/v932-official-session-20261216/nextday-pointer.json",
 "data/nextday-daytrade/archive/2026-12-16-06de16930c71e987bc997517d5b67a640bfdfcd90beea136087c833201f88b1b.json": "scripts/fixtures/v932-official-session-20261216/nextday-rank.json"
};
const readPublished=(name,encoding)=>fs.readFile(path.join(root,(!compareCore&&!currentReplay&&knownFiles[name])||name),encoding);
async function main(){
 const market=JSON.parse(await readPublished('data/market/latest.json','utf8'));
 const expected=new Map(market.rows.map(q=>[q.code,q]));
 const manifestForGate=await readPublished('data/research/manifest.json','utf8');
 const {makeLiquidityFixture}=require('../fixtures/liquidity-v957-ui.cjs');
 const liquidityFixture=makeLiquidityFixture(market,manifestForGate);

 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://local'),file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
   if(url.pathname==='/data/strategy-liquidity/latest.json'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify(liquidityFixture));}
   if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
   const ext=path.extname(file),raw=await readPublished(path.relative(root,file)),bytes=file===path.join(root,'index.html')?stampRelease(raw.toString('utf8')):raw;
   res.writeHead(200,{'content-type':({'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'})[ext]||'application/octet-stream'});res.end(bytes);
  }catch(e){res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  const useWebKit=process.env.RANK_BROWSER==='webkit';
  browser=await (useWebKit?webkit.launch({headless:true}):chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true}));
  const context=await browser.newContext({viewport:{width:428,height:926},deviceScaleFactor:3,hasTouch:true,isMobile:true,acceptDownloads:true});
  await context.addInitScript(()=>{
   globalThis.rootShare=[];
   Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
   Object.defineProperty(navigator,'share',{configurable:true,value:async r=>globalThis.rootShare.push(r.files.map(f=>({type:f.type,size:f.size})))});
  });
  const page=await context.newPage();
  const origin='http://127.0.0.1:'+server.address().port;
  let workerCalls=0;
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin===origin)return route.continue();
   if(compareCore&&['shitou-market-analysis-v932.d318426.workers.dev','shitou-stock-analysis-v932.d318426.workers.dev'].includes(u.hostname)&&u.searchParams.get('profile')==='CORE')return route.continue();
   if(u.hostname.endsWith('.workers.dev')&&u.searchParams.get('market')==='ALL_STOCKS')workerCalls++;
   return route.abort();
  });
  const observed=Date.parse(market.generatedAt);
  assert.ok(Number.isFinite(observed)&&observed<=Date.now(),'archive capture must already exist');
  await page.clock.setFixedTime(new Date(Math.max(Date.parse(market.tradeDateIso+'T11:00:00Z'),currentReplay?observed:0)));
  await page.goto(origin,{waitUntil:'load',timeout:60000});
  for(const loader of ['loadMomentumMarketBundleV377737','loadDayTradeMarketBundleV377736']){
   const actual=await page.evaluate(async name=>{
    const b=await globalThis[name]();
    return {hash:b.meta.snapshotContentSha256,date:b.meta.completedTradeDate,source:b.source,provenance:b.meta.source,boundProvenance:ShitouSelectionDataV2.getSnapshot()?.meta?.source,wrapped:globalThis[name].__officialV932===true,keys:Object.keys(b),ready:b.meta.quoteSourcesReady,total:b.snapshotRows,rows:[...b.map].map(([code,q])=>({code,market:q.market,open:q.open,high:q.high,low:q.low,close:q.close,volume:q.volume,tradeValue:q.tradeValue})),bound:ShitouSelectionDataV2.getSnapshot()?.meta?.snapshotContentSha256};
   },loader);
   assert.equal(actual.hash,market.contentSha256);
   assert.equal(actual.bound,market.contentSha256);
   assert.equal(actual.date,market.tradeDateIso);
   assert.match(actual.source,/官方完成日封存/,loader+' source receipt: '+JSON.stringify({source:actual.source,provenance:actual.provenance,boundProvenance:actual.boundProvenance,wrapped:actual.wrapped,keys:actual.keys,ready:actual.ready,workerCalls}));
   assert.deepEqual(actual.ready,{twse:true,tpex:true});
   assert.equal(actual.total,market.rows.length);
   assert.equal(actual.rows.length,market.rows.length);
   for(const q of actual.rows){const e=expected.get(q.code);assert.ok(e,q.code);for(const field of ['market','open','high','low','close','volume','tradeValue'])assert.equal(q[field],e[field],q.code+' '+field);}
   console.log('PASS official source '+loader+' '+actual.total+' rows '+actual.hash);
  }
  assert.equal(workerCalls,0,'verified official source must not query stale full-market Worker');
  if(currentReplay){console.log('PASS current official archive replay: '+market.tradeDateIso+' captured '+market.generatedAt+'; no stale Worker fallback');return;}
  const manifestBytes=await readPublished('data/research/manifest.json');
  const manifestHash=createHash('sha256').update(manifestBytes).digest('hex');
  const date=market.tradeDateIso,release=require('../../version-v50.js'),version=release.webRankArchiveVersion||release.displayCode;
  const {code,name,close}=expected.get('2330');
  const row={code,name,close,date};
  const rank={schema:'WEB_STRATEGY_RANK_ARCHIVE_V1',date,total:market.rows.length,snapshotHash:market.contentSha256,historyManifestHash:manifestHash,
   auditMode:'production',testedVersion:version,complete:false,planned:2,scanned:2,deferred:0,unavailable:1,formal:1,
   coverage:{data:1,failed:0,pending:0,deferred:0,unparsed:0},rows:[row],top8:[row],observations:[]};
  let rankMode='production';
  const {webStrategyNames,webStrategyRules}=await import('../../web-strategy-rank-archive-v932.mjs');
  const archive=strategy=>{
   const candidate={...row,...({4:{score:80,grade:'A',distancePct:2},5:{volumeRatioPrev:3,tradeValue:600000000,ma20:close-1,ma20Prev:close-2,closePrev:close-2},6:{score:80}}[strategy])};
   const total=strategy===6?rank.total+44:rank.total;
   const plan=strategy>=4?total:rank.planned;
   return JSON.stringify({...rank,total,scanned:plan,planned:plan,officialUniverse:rank.total,strategy,auditMode:rankMode,
    strategyName:webStrategyNames[strategy],ruleVersion:webStrategyRules[strategy],generatedAt:date+'T11:00:00Z',rows:[candidate],top8:[candidate]});
  };
  const fixture=route=>{
   const path=new URL(route.request().url()).pathname;
   if(path.endsWith('/manifest.json'))return route.fulfill({json:{schema:'WEB_STRATEGY_RANK_MANIFEST_V1',date,version,
    snapshotHash:rank.snapshotHash,historyManifestHash:manifestHash,
    ranks:Object.fromEntries([1,2,3,4,5,6].map(n=>[n,createHash('sha256').update(archive(n)).digest('hex')]))}});
   const strategy=Number(path.match(/strategy-(\d)\.json$/)?.[1]);
   return route.fulfill({contentType:'application/json',body:archive(strategy)});
  };
  await page.route('**/data/web-strategy-ranks/*/*.json',fixture);
  const filters=['momentum','daytrade','strong','mainforce','lowbase','macdplus'];
  for(const [i,filter] of filters.entries()){
   await page.evaluate(key=>ShitouWorkspaceV831.select('filters',key),filter);
   const detail=page.locator('#officialStrategyRank'+(i+1));
   await detail.locator('summary').click();
   if(i===1){
    const {loadNextDayRank}=await import('../../nextday-daytrade-rank-v932.mjs');
    const official=await loadNextDayRank(date,file=>readPublished(file,'utf8'));
    const {filterRankLiquidity}=await import('../../strategy-liquidity-v957.mjs');const admitted=filterRankLiquidity(official,liquidityFixture,{daytrade:true});
    await detail.getByText(admitted.complete?'完整市場核驗':'部分市場核驗',{exact:false}).waitFor();
    assert.deepEqual((await detail.locator('li').allTextContents()).map(x=>x.split(' ')[0]),admitted.rows.map(r=>r.code));
    await detail.locator('summary').click();
    continue;
   }
   await detail.locator('li').waitFor({state:'visible'});
   assert.match(await detail.textContent(),/正式候選 1 檔｜資料不足 1 檔｜部分市場核驗/);
   assert.match(await detail.locator('li').textContent(),/^2330 /);
   if(!compareCore){
    await detail.getByRole('button',{name:'榜單圖片與分享'}).click();
    await page.waitForFunction(()=>{
     const img=document.getElementById('imagePreviewImg'),share=document.getElementById('imageShareButton');
     return img?.naturalWidth===1284&&img.naturalHeight===2778&&share&&!share.disabled;
    });
    const download=page.waitForEvent('download');
    await page.locator('#imageDownloadLink').click();
    assert.match((await download).suggestedFilename(),/正式榜單\.png$/);
    const count=await page.evaluate(()=>globalThis.rootShare.length);
    await page.locator('#imageShareButton').click();
    await page.waitForFunction(n=>globalThis.rootShare.length>n,count);
    const files=await page.evaluate(()=>globalThis.rootShare.at(-1));
    assert.ok(files.some(f=>f.size>0&&f.type==='image/jpeg'));
    await page.evaluate(()=>closeInfographicPreviewV3328());
   }
   await detail.locator('summary').click();
  }
  if(!compareCore){
   await page.waitForFunction(()=>new Promise(resolve=>{
    const request=indexedDB.open('shito-strategy-scan-v932',1);
    request.onsuccess=()=>{
     const db=request.result,tx=db.transaction('scans','readonly'),keys=tx.objectStore('scans').getAllKeys();
     tx.oncomplete=()=>{db.close();resolve(keys.result.filter(k=>k.includes('published-archive')).length===5);};
    };
    request.onerror=()=>resolve(false);
   }));
   const reopened=await context.newPage();
   let downloadedRanks=0;
   reopened.on('request',req=>{if(/\/web-strategy-ranks\/.*\/strategy-[1-6]\.json$/.test(new URL(req.url()).pathname))downloadedRanks++;});
   try{
    await reopened.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await reopened.route('**/data/web-strategy-ranks/*/*.json',fixture);
    await reopened.clock.setFixedTime(new Date(date+'T11:00:00Z'));
    await reopened.goto(origin,{waitUntil:'load',timeout:60000});
    for(const [i,filter] of filters.entries()){
     await reopened.evaluate(key=>ShitouWorkspaceV831.select('filters',key),filter);
     const detail=reopened.locator('#officialStrategyRank'+(i+1));
     await detail.locator('summary').click();
     if(i===1){await detail.getByText('完整市場核驗',{exact:false}).waitFor();continue;}
     await detail.getByText('已核對同日快取',{exact:false}).waitFor({state:'visible'});
     assert.match(await detail.locator('li').textContent(),/^2330 /);
     await detail.locator('summary').click();
    }
    assert.equal(downloadedRanks,0,'the same manifest restores all six archives without downloading the rank files again');
   }finally{await reopened.close();}
  }
  rankMode='candidate-pages-replay';
  await page.evaluate(()=>ShitouWorkspaceV831.select('filters','strong'));
  const detail=page.locator('#officialStrategyRank3');
  await detail.locator('summary').click();
  await detail.getByText('盤後正式榜單尚未核驗。',{exact:false}).waitFor({state:'visible'});
  assert.equal(await detail.locator('li').count(),0);
  console.log('PASS: six active strategies render verified archive fixtures and reject candidate replay data');
  if(!compareCore)console.log('PASS: six archive fixtures persist across pages, produce PNG previews and downloads and hand JPEG files to native sharing');
  if(compareCore){
   const pairs=await page.evaluate(async codes=>{
    const bundle=await loadDayTradeMarketBundleV377736();
    const comparisons=[];
    const pick=(item,payload)=>{
     const receipt=payload.results.find(x=>x.code===item.code);
     if(!receipt?.ok)throw Error(item.code+' '+(receipt?.error||'missing CORE receipt'));
     const c=dayTradeCandidateV1(receipt.data,item.q);
     return {code:item.code,date:receipt.data.closeDate,history:receipt.data.dailyBasisV2?.normalizedHistoryFingerprint,
      eligible:c.eligible,reason:c.reason,grade:c.grade,score:c.score?.final,setup:c.setup?.key,
      close:c.metrics?.close,avg5Lots:c.metrics?.avg5Lots,volumeRatio:c.metrics?.volRatio,hard:c.hardFails,base:c.baseFails};
    };
    for(const code of codes){
     const item={code,q:bundle.map.get(code)};
     const probe=async run=>{try{return {result:pick(item,await run())};}catch(e){return {error:String(e.message||e)};}};
     const proxy=await probe(()=>fetchDeepBatchViaMarketWorkerV3768([item],'CORE',{maxAttempts:1}));
     const direct=await probe(()=>fetchDayTradeCoreFallbackV932(item));
     comparisons.push({code,market:item.q?.market,date:bundle.meta.completedTradeDate,proxy,direct});
    }
    return comparisons;
   },['2330','5274','5347','6614']);
   console.log('CORE_ROUTE_COMPARISON='+JSON.stringify(pairs));
   for(const {code,proxy,direct} of pairs){
    assert.ok(proxy.result?.history,code+' market-proxy CORE failed: '+(proxy.error||'normalized history proof missing'));
    assert.ok(direct.result?.history,code+' direct CORE failed: '+(direct.error||'normalized history proof missing'));
    assert.deepEqual(direct.result,proxy.result);
   }
   console.log('PASS: live direct and market-proxy CORE agree on normalized history and daytrade selection for '+pairs.length+' stocks');
  }
  if(!compareCore){
   // Authentic 12/18 inputs have unchanged, authentic archive digests but
   // three new listings lacked same-day official industry classifications.
   await page.route('**/data/market/latest.json',async route=>route.fulfill({contentType:'application/json',body:await fs.readFile(path.join(root,'scripts/fixtures/v932-source-coverage-20261218/market.json'))}));
   await page.route('**/data/research/manifest.json',async route=>route.fulfill({contentType:'application/json',body:await fs.readFile(path.join(root,'scripts/fixtures/v932-source-coverage-20261218/manifest.json'))}));
   await page.clock.setFixedTime(new Date('2026-12-18T11:00:00Z'));
   const coverage=await page.evaluate(async()=>{
    try{await ShitouStrategyExtensionsV1.loadBundle({verifiedScan:true});return 'unsafe acceptance';}
    catch(error){return String(error.message);}
   });
   assert.match(coverage,/官方快照不符合原選股資料合約/);
   await page.unroute('**/data/market/latest.json');
   await page.unroute('**/data/research/manifest.json');
   await page.clock.setFixedTime(new Date(date+'T11:00:00Z'));
   console.log('PASS: genuine 12/18 source with incomplete industries remains unverified');
  }
  await page.route('**/data/market/latest.json',async route=>{
   const bad={...market,contentSha256:'0'.repeat(64)};
   await route.fulfill({contentType:'application/json',body:JSON.stringify(bad)});
  });
  const rejected=await page.evaluate(async()=>{try{await ShitouStrategyExtensionsV1.loadBundle({verifiedScan:true});return false;}catch{return true;}});
  assert.equal(rejected,true,'tampered source must fail closed');
 }finally{try{await browser?.close();}finally{await new Promise(resolve=>server.close(resolve));}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
