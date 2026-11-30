'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..');
const compareCore=process.env.V932_COMPARE_DIRECT_CORE==='1';
async function main(){
 const market=JSON.parse(await fs.readFile(path.join(root,'data/market/latest.json'),'utf8'));
 const expected=new Map(market.rows.map(q=>[q.code,q]));
 const server=http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://local'),file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
   if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
   const bytes=await fs.readFile(file),ext=path.extname(file);
   res.writeHead(200,{'content-type':({'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json'})[ext]||'application/octet-stream'});res.end(bytes);
  }catch(e){res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true});
  const page=await browser.newPage({viewport:{width:428,height:926},deviceScaleFactor:3});
  const origin='http://127.0.0.1:'+server.address().port;
  let workerCalls=0;
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin===origin)return route.continue();
   if(compareCore&&['shitou-market-analysis-v932.d318426.workers.dev','shitou-stock-analysis-v932.d318426.workers.dev'].includes(u.hostname)&&u.searchParams.get('profile')==='CORE')return route.continue();
   if(u.hostname.endsWith('.workers.dev')&&u.searchParams.get('market')==='ALL_STOCKS')workerCalls++;
   return route.abort();
  });
  await page.clock.setFixedTime(new Date(market.tradeDateIso+'T11:00:00Z'));
  await page.goto(origin,{waitUntil:'load',timeout:60000});
  for(const loader of ['loadMomentumMarketBundleV377737','loadDayTradeMarketBundleV377736']){
   const actual=await page.evaluate(async name=>{
    const b=await globalThis[name]();
    return {hash:b.meta.snapshotContentSha256,date:b.meta.completedTradeDate,source:b.source,ready:b.meta.quoteSourcesReady,total:b.snapshotRows,rows:[...b.map].map(([code,q])=>({code,market:q.market,open:q.open,high:q.high,low:q.low,close:q.close,volume:q.volume,tradeValue:q.tradeValue})),bound:ShitouSelectionDataV2.getSnapshot()?.meta?.snapshotContentSha256};
   },loader);
   assert.equal(actual.hash,market.contentSha256);
   assert.equal(actual.bound,market.contentSha256);
   assert.equal(actual.date,market.tradeDateIso);
   assert.match(actual.source,/官方完成日封存/);
   assert.deepEqual(actual.ready,{twse:true,tpex:true});
   assert.equal(actual.total,market.rows.length);
   assert.equal(actual.rows.length,market.rows.length);
   for(const q of actual.rows){const e=expected.get(q.code);assert.ok(e,q.code);for(const field of ['market','open','high','low','close','volume','tradeValue'])assert.equal(q[field],e[field],q.code+' '+field);}
   console.log('PASS official source '+loader+' '+actual.total+' rows '+actual.hash);
  }
  assert.equal(workerCalls,0,'verified official source must not query stale full-market Worker');
  const manifestBytes=await fs.readFile(path.join(root,'data/research/manifest.json'));
  const manifestHash=createHash('sha256').update(manifestBytes).digest('hex');
  const date=market.tradeDateIso,version=require('../../version-v50.js').displayCode;
  const {code,name,close}=expected.get('2330');
  const row={code,name,close,date};
  const rank={schema:'WEB_STRATEGY_RANK_ARCHIVE_V1',date,total:market.rows.length,snapshotHash:market.contentSha256,historyManifestHash:manifestHash,
   auditMode:'production',testedVersion:version,complete:false,planned:2,scanned:2,deferred:0,unavailable:1,formal:1,
   coverage:{data:1,failed:0,pending:0,deferred:0,unparsed:0},rows:[row],top8:[row],observations:[]};
  let rankMode='production';
  await page.route('**/data/web-strategy-ranks/*/*.json',route=>{
   const strategy=Number(new URL(route.request().url()).pathname.match(/strategy-(\d)\.json$/)?.[1]);
   return route.fulfill({json:{...rank,strategy,auditMode:rankMode}});
  });
  for(const [i,filter] of ['momentum','daytrade','strong'].entries()){
   await page.evaluate(key=>ShitouWorkspaceV831.select('filters',key),filter);
   const detail=page.locator('#officialStrategyRank'+(i+1));
   await detail.locator('summary').click();
   await detail.locator('li').waitFor({state:'visible'});
   assert.match(await detail.textContent(),/正式候選 1 檔｜資料不足 1 檔｜部分市場核驗/);
   assert.match(await detail.locator('li').textContent(),/^2330 /);
   await detail.locator('summary').click();
  }
  rankMode='candidate-pages-replay';
  const detail=page.locator('#officialStrategyRank3');
  await detail.locator('summary').click();
  await detail.getByText('盤後正式榜單尚未核驗。',{exact:false}).waitFor({state:'visible'});
  assert.equal(await detail.locator('li').count(),0);
  console.log('PASS: original three website strategies render verified production rank envelopes and reject candidate replay data');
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
  await page.route('**/data/market/latest.json',async route=>{
   const bad={...market,contentSha256:'0'.repeat(64)};
   await route.fulfill({contentType:'application/json',body:JSON.stringify(bad)});
  });
  const rejected=await page.evaluate(async()=>{try{await ShitouStrategyExtensionsV1.loadBundle({verifiedScan:true});return false;}catch{return true;}});
  assert.equal(rejected,true,'tampered source must fail closed');
 }finally{try{await browser?.close();}finally{await new Promise(resolve=>server.close(resolve));}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
