'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const meta={date:'2026-11-27',strategy:2,ruleVersion:'test1',scope:'all',snapshotVersion:'test',params:{}};
test('hung IndexedDB open returns to scanner and closes a late connection',async()=>{
 const {createIndexedStrategyScanCache}=await import('../../strategy-scan-cache-v932.mjs');
 const req={};let closed=false;
 const c=createIndexedStrategyScanCache({open:()=>req});
 assert.equal(await c.read(meta),null);
 req.result={close(){closed=true;}};
 req.onsuccess();
 assert.equal(closed,true);
});
test('hung transaction returns to scanner and aborts pending write',async()=>{
 const {createIndexedStrategyScanCache}=await import('../../strategy-scan-cache-v932.mjs');
 const req={};let aborted=false;
 const tx={objectStore:()=>({put(){},openKeyCursor:()=>({})}),abort(){aborted=true;}};
 const db={transaction:()=>tx,close(){}};
 const c=createIndexedStrategyScanCache({open(){queueMicrotask(()=>{req.result=db;req.onsuccess();});return req;}});
 assert.equal(await c.write(meta,{verified:true,status:'complete',result:{rows:[]}}),false);
 assert.equal(aborted,true);
});
