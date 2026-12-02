'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright-core');
async function main(){
 const source=await fs.readFile(path.join(__dirname,'../../strategy-scan-cache-v932.mjs'));
 const server=http.createServer((req,res)=>{
  if(req.url==='/cache.mjs'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(source);}
  else{res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><title>Cache test</title>');}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',headless:true});
  const context=await browser.newContext();
  const url='http://127.0.0.1:'+server.address().port;
  let page=await context.newPage();
  await page.goto(url);
  const seed=await page.evaluate(async()=>{
   const {createIndexedStrategyScanCache}=await import('/cache.mjs');
   const c=createIndexedStrategyScanCache(indexedDB);
   const base={date:'2026-11-27',ruleVersion:'test-v1',scope:'all',snapshotVersion:'a',params:{limit:1}};
   return Promise.all(Array.from({length:6},(_,i)=>c.write({...base,strategy:i+1},{verified:true,status:'complete',result:{rows:[{code:String(2300+i)}]}})));
  });
  assert.deepEqual(seed,Array(6).fill(true),'six IndexedDB writes');
  await page.close();
  page=await context.newPage();
  await page.goto(url);
  const actual=await page.evaluate(async()=>{
   const {createIndexedStrategyScanCache}=await import('/cache.mjs');
   const c=createIndexedStrategyScanCache(indexedDB);
   const base={date:'2026-11-27',ruleVersion:'test-v1',scope:'all',snapshotVersion:'a',params:{limit:1}};
   const m={...base,strategy:1};
   const rows=await Promise.all(Array.from({length:6},(_,i)=>c.read({...base,strategy:i+1})));
   const mismatch=await Promise.all([{date:'2026-11-30'},{ruleVersion:'test-v2'},{snapshotVersion:'b'},{scope:'100'},{params:{limit:2}}].map(ch=>c.read({...m,...ch})));
   const forced=await c.read(m,{force:true});
   const rejected=await c.write(m,{verified:true,status:'aborted',result:{rows:[]}});
   const intact=await c.read(m);
   const large=await c.write({...m,scope:'large'},{verified:true,status:'partial-finalized',result:{rows:[],unavailable:129,payload:'x'.repeat(6*1024*1024)}});
   const largeRead=await c.read({...m,scope:'large'});
   const replacement={...m,date:'2026-11-30',snapshotVersion:'b'};
   const updated=await c.write(replacement,{verified:true,status:'complete',result:{rows:[]}});
   const old=await c.read(m),newer=await c.read(replacement),other=await c.read({...base,strategy:2});
   const removed=await c.remove(replacement),afterRemove=await c.read(replacement);
   const blocked=createIndexedStrategyScanCache({open(){throw Error('blocked');}});
   return {codes:rows.map(r=>r?.result.rows[0].code),mismatch,forced,rejected,intact:intact?.result.rows[0].code,large,largeRead:largeRead?.result.payload.length,partial:largeRead?.status,updated,old,newer:newer?.result.rows,other:other?.result.rows[0].code,removed,afterRemove,blockedRead:await blocked.read(m),blockedWrite:await blocked.write(m,{verified:true,status:'complete',result:{rows:[]}})};
  });
  assert.deepEqual(actual.codes,['2300','2301','2302','2303','2304','2305']);
  assert.deepEqual(actual.mismatch,Array(5).fill(null));
  assert.equal(actual.forced,null);
  assert.equal(actual.rejected,false);
  assert.equal(actual.intact,'2300');
  assert.equal(actual.large,true);
  assert.equal(actual.largeRead,6*1024*1024);
  assert.equal(actual.partial,'partial-finalized');
  assert.equal(actual.updated,true);
  assert.equal(actual.old,null);
  assert.deepEqual(actual.newer,[]);
  assert.equal(actual.other,'2301');
  assert.equal(actual.removed,true);
  assert.equal(actual.afterRemove,null);
  assert.equal(actual.blockedRead,null);
  assert.equal(actual.blockedWrite,false);
  await context.close();
  console.log('PASS: real IndexedDB six strategies, new page, key isolation, force, aborted scan, 6 MiB payload, cleanup and denied storage');
 }finally{
  try{await browser?.close();}finally{await new Promise(resolve=>server.close(resolve));}
 }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
