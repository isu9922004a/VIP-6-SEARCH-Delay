import test from 'node:test';import assert from 'node:assert/strict';import {loadTimesfmResearch,compareTimesfm,sha256} from './timesfm-research-v1.mjs';
const h='a'.repeat(64),asOf='2026-12-24',targetDates=Array.from({length:20},(_,i)=>new Date(Date.UTC(2026,11,28+i)).toISOString().slice(0,10));
const ctx={symbol:'2385',market:'TWSE',asOf,close:97,snapshotHash:h,historyManifestHash:h,archiveSha256:h,targetDates};
const base={schema:'shitou-timesfm-research-v1',state:'READY',...ctx,lookback:120,inputStart:'2026-07-01',inputEnd:asOf,model:{id:'google/timesfm-2.5-200m-pytorch',revision:'1d952420fba87f3c6dee4f240de0f1a0fbc790e3',weightsSHA256:'2f776efe6245e42b24bc4153ffdf61810140210e4bd3b01fb21f7aa779ab6ce8',packageVersion:'2.0.2'},execution:{schema:'timesfm-execution-v1',backend:'PYTORCH_TIMESFM_2_5',simulation:false,completed:true,inputSHA256:h,outputSHA256:h,modelWeightsSHA256:'2f776efe6245e42b24bc4153ffdf61810140210e4bd3b01fb21f7aa779ab6ce8',generatedAt:'2026-12-24T14:00:00+08:00'},horizons:[1,3,5,20].map(n=>({horizon:n,date:targetDates[n-1],p10:90,median:99,p90:108})),researchOnly:true,performanceValidated:false,tradeAllowed:false};
async function load(f=base,c=ctx,receiptChange={},bOverride){const b=JSON.stringify(f),r={schema:'shitou-timesfm-receipt-v1',state:'READY',...ctx,path:'stocks/2385.json',sha256:await sha256(b),...receiptChange};return loadTimesfmResearch(async p=>p.includes('/receipts/')?JSON.stringify(r):bOverride??b,c);}
test('valid optional research leaves input intact and permits exact window comparison only',async()=>{const f=structuredClone(base);f.historySignature='11111111';f.kronos={model:'NeoQuasar/Kronos-small',revision:'901c26c1332695a2a8f243eb2f37243a37bea320',historySignature:f.historySignature,sha256:h,lookback:f.lookback,inputStart:f.inputStart,inputEnd:f.inputEnd,sameWindow:true,horizons:f.horizons};const v=await load(f);assert.equal(v.state,'READY');assert.equal(v.tradeAllowed,false);assert.equal(compareTimesfm(v).state,'COMPARABLE');assert.equal(compareTimesfm(v).rows[0].direction,'同向偏多');f.kronos.lookback=160;const mismatch=await load(f);assert.equal(mismatch.kronos,null);assert.equal(compareTimesfm(mismatch).state,'INDEPENDENT');assert.equal(compareTimesfm(mismatch).rows[0].kronosMedian,null);});
test('wrong receipt, missing official evidence, hash mismatch or old snapshot fail closed',async()=>{for(const [c,r,b]of [[{...ctx,asOf:'2026-12-23'},{},null],[{...ctx,archiveSha256:null},{},null],[{...ctx,targetDates:null},{},null],[ctx,{path:'../fake.json'},null],[ctx,{sha256:'b'.repeat(64)},null],[ctx,{},'{}'],[ctx,{state:'UNAVAILABLE'},null]])assert.equal((await load(base,c,r,b)).state,'PENDING');});
test('cannot pass mismatched closing price, simulation, unsafe flags, invalid horizon, dates or skewed estimates',async()=>{for(const mutate of [f=>f.close=100,f=>f.tradeAllowed=true,f=>f.performanceValidated=true,f=>f.execution.simulation=true,f=>f.model.revision='main',f=>f.lookback=59,f=>f.targetDates[0]='2026-12-25',f=>f.horizons[0].p10=101,f=>f.horizons[0].date='2026-12-25',f=>f.inputEnd='2026-12-23']){const f=structuredClone(base);mutate(f);assert.equal((await load(f)).state,'PENDING');}});

test('supplemental Kronos only opens an independently sealed identical official window',async()=>{
 const f={...base,historySignature:'11111111'};
 const b=JSON.stringify(f),parent={schema:'shitou-timesfm-receipt-v1',state:'READY',...ctx,path:'stocks/2385.json',sha256:await sha256(b)};
 const k={schema:'shitou-timesfm-kronos-aligned-v1',state:'READY',...ctx,timesfmSha256:parent.sha256,
  historySignature:f.historySignature,lookback:f.lookback,inputStart:f.inputStart,inputEnd:f.inputEnd,sameWindow:true,
  model:'NeoQuasar/Kronos-small',revision:'901c26c1332695a2a8f243eb2f37243a37bea320',
  tokenizerRevision:'0e0117387f39004a9016484a186a908917e22426',codeCommit:'67b630e67f6a18c9e9be918d9b4337c960db1e9a',
  execution:{backend:'PYTORCH_KRONOS',simulation:false,completed:true,generatedAt:'2026-12-27T15:00:00+08:00',
   inputCutoff:'2026-12-24T13:30:00+08:00',inputTensorSHA256:h,rawSamplesSHA256:h,
   modelWeightsSHA256:'b082dfcbd8e8c142a725c8bbb99781802f38fec81210e13479effb32b3c3e020',
   tokenizerWeightsSHA256:'59d85f6af76a2c3b8240ea06cb21db4213b4eeca053f246b23e29cf832fc6bee',sampleCount:150,runtimeSeconds:23.5,validSampleCount:150,validCloseSampleCount:150,validCandlePaths:7,validCandlePathCount:7,invalidOhlcCount:467,distributionPolicy:'ALL_ORIGINAL_POSITIVE_CLOSE_SAMPLES'},
  horizons:f.horizons.map(x=>({...x,median:94})),researchOnly:true,performanceValidated:false,tradeAllowed:false};
 async function readPair(kChange={},rChange={},missing=false){
  const data={...k,...kChange},kb=JSON.stringify(data),receipt={schema:'shitou-timesfm-kronos-receipt-v1',state:'READY',...ctx,
   timesfmSha256:parent.sha256,path:'data/timesfm-kronos/stocks/2385.json',sha256:await sha256(kb),...rChange};
  const files={'data/timesfm/receipts/2385.json':JSON.stringify(parent),'data/timesfm/stocks/2385.json':b,
   'data/timesfm-kronos/receipts/2385.json':JSON.stringify(receipt),'data/timesfm-kronos/stocks/2385.json':kb};
  return loadTimesfmResearch(async p=>{if(missing&&p.includes('timesfm-kronos'))throw Error('missing');return files[p];},ctx);
 }
 const paired=await readPair();assert.equal(paired.kronos.source,'ALIGNED_KRONOS_SUPPLEMENT');assert.equal(paired.kronos.horizons[0].median,94);
 assert.equal(compareTimesfm(paired).state,'COMPARABLE');assert.equal(compareTimesfm(paired).rows[0].direction,'方向不一致');
 for(const [kc,rc,missing] of [[{lookback:160},{}],[{historySignature:'22222222'},{}],[{timesfmSha256:h},{}],[{state:'PENDING'},{}],
  [{execution:{...k.execution,simulation:true}},{}],[{execution:{...k.execution,generatedAt:'2026-12-28T00:00:00+08:00'}},{}],
  [{execution:{...k.execution,inputCutoff:'2026-12-23T13:30:00+08:00'}},{}],[{execution:{...k.execution,sampleCount:1}},{}],[{execution:{...k.execution,validCloseSampleCount:149}},{}],[{execution:{...k.execution,validSampleCount:149}},{}],[{execution:{...k.execution,invalidOhlcCount:3001}},{}],
  [{execution:{...k.execution,modelWeightsSHA256:h}},{}],[{tradeAllowed:true},{}],[{targetDates:[...targetDates].reverse()},{}],
  [{},{sha256:h}],[{},{timesfmSha256:h}],[{},{path:'../fake.json'}],[{},{asOf:'2026-12-23'}],[{},{},true]]){
    const result=await readPair(kc,rc,missing);assert.equal(result.state,'READY');assert.equal(result.kronos,null);assert.equal(compareTimesfm(result).state,'INDEPENDENT');
 }
 const old={...f,kronos:{model:'NeoQuasar/Kronos-small',revision:k.revision,historySignature:f.historySignature,sha256:h,lookback:f.lookback,inputStart:f.inputStart,inputEnd:f.inputEnd,sameWindow:true,horizons:f.horizons}};
 const ob=JSON.stringify(old),or={...parent,sha256:await sha256(ob)};let n=0;
 const v=await loadTimesfmResearch(async p=>{n++;if(p==='data/timesfm/receipts/2385.json')return JSON.stringify(or);if(p==='data/timesfm/stocks/2385.json')return ob;throw Error('unneeded');},ctx);
 assert.equal(n,2);assert.equal(compareTimesfm(v).state,'COMPARABLE');
});
