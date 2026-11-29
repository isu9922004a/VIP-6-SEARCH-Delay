'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'../..');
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
  await page.route('**/data/market/latest.json',async route=>{
   const bad={...market,contentSha256:'0'.repeat(64)};
   await route.fulfill({contentType:'application/json',body:JSON.stringify(bad)});
  });
  const rejected=await page.evaluate(async()=>{try{await ShitouStrategyExtensionsV1.loadBundle({verifiedScan:true});return false;}catch{return true;}});
  assert.equal(rejected,true,'tampered source must fail closed');
 }finally{try{await browser?.close();}finally{await new Promise(resolve=>server.close(resolve));}}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
