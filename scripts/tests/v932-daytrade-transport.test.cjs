'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {observeDayTradeTransport}=require('../daytrade-transport-diagnostic.cjs');

test('daytrade transport observes timings and retries without changing requests', async t=>{
  const page=new EventEmitter(),logs=[];
  t.mock.method(console,'log',s=>logs.push(s));
  const report=observeDayTradeTransport(page);
  function request(profile,codes,status,ms,rows,error,host='example.workers.dev'){
    const url=new URL('https://'+host+'/');
    url.searchParams.set('market','DEEP_SCAN');
    if(profile)url.searchParams.set('profile',profile);
    url.searchParams.set('codes',codes);
    return {url:()=>url.href,timing:()=>({responseEnd:ms}),response:async()=>({status:()=>status,ok:()=>status===200,json:async()=>({results:rows})}),failure:()=>({errorText:error})};
  }
  page.emit('requestfinished',request('CORE','2330',200,100,[{ok:true}]));
  page.emit('requestfinished',request('CORE','2330',200,300,[{ok:false,error:'Worker exceeded resource limits'}]));
  page.emit('requestfinished',request(null,'2317',429,500,[]));
  page.emit('requestfailed',request('CORE','2454',0,-1,[],'net::ERR_TIMED_OUT'));
  page.emit('requestfailed',request('CORE','2603',0,-1,[],'net::ERR_ABORTED'));
  page.emit('requestfinished',request('CORE','9999',200,1,[{ok:true}],null,'example.com'));
  page.emit('requestfinished',{
    url:()=> 'https://stock.workers.dev/?stock=2330&mode=SCAN_LITE&profile=CORE',
    timing:()=>({responseEnd:55}),response:async()=>({status:()=>200,ok:()=>true,json:async()=>({stock:'2330',scanLiteProfile:{profile:'CORE'}})})
  });
  await report();
  assert.equal(logs.length,1);
  const v=JSON.parse(logs[0].split('DAYTRADE_TRANSPORT_DIAGNOSTIC=')[1]);
  const core=v.summary.find(x=>x.profile==='CORE'&&x.transport==='market'&&x.status===200);
  assert.equal(core.count,2);
  assert.equal(core.rowsOk,1);
  assert.equal(core.rowsFailed,1);
  assert.equal(core.rowFailures.resource,1);
  const sample=v.samples.find(x=>x.reason==='resource');
  assert.equal(sample.code,'2330');
  assert.equal(sample.httpStatus,200);
  assert.equal(sample.endpoint,'https://example.workers.dev/');
  assert.match(sample.message,/resource limits/);
  assert.equal(core.p50Ms,100);
  assert.equal(core.p95Ms,300);
  assert.equal(v.profiles.CORE.repeatedCodes,1);
  assert.equal(v.profiles.CORE.attempts,5);
  assert.equal(v.profiles.CORE.uniqueCodes,3);
  assert.ok(v.summary.some(x=>x.profile==='FULL'&&x.status===429));
  assert.ok(v.summary.some(x=>x.kind==='aborted'));
  assert.ok(v.summary.some(x=>x.kind==='timeout'));
  assert.ok(v.summary.some(x=>x.profile==='CORE'&&x.transport==='stock'&&x.rowsOk===1&&x.p50Ms===55));
});

test('daytrade direct CORE recovery keeps the same selection normalization and rejects mismatched data',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
 const start=html.indexOf('async function fetchDayTradeCoreFallbackV932(');
 const end=html.indexOf('function isDayTradeResourceLimitV41(',start);
 assert.ok(start>=0&&end>start,'direct CORE fallback source missing');
 const item={code:'2330',q:{market:'TWSE',quoteDate:'2026-11-27'}};
 const raw={stock:'2330',scanLiteProfile:{profile:'CORE'}};
 const calls=[];
 let snapshot={identity:'2026-11-27'},body=raw,onFetch=()=>{};
 const control=new Set();
 const ctx=vm.createContext({
  API_BASE_URL:'https://stock.example.test',dayTradeScanAbortV1:false,AbortController,setTimeout,clearTimeout,
  registerScanControllerV39B12OPT:ctl=>(control.add(ctl),ctl),releaseScanControllerV39B12OPT:ctl=>control.delete(ctl),
  fetch:async(url,opts)=>{calls.push({url,opts});onFetch();return new Response(JSON.stringify(body));},
  ShitouSelectionDataV2:{getSnapshot:()=>snapshot,harmonize:async(items,packet,profile)=>{calls.push({items,packet,profile});return packet;}}
 });
 vm.runInContext(html.slice(start,end),ctx);
 const packet=await ctx.fetchDayTradeCoreFallbackV932(item);
 assert.equal(calls[0].url,'https://stock.example.test/?stock=2330&mode=SCAN_LITE&profile=CORE');
 assert.equal(calls[0].opts.cache,'no-store');
 assert.equal(calls[1].items[0],item);
 assert.equal(calls[1].profile,'CORE');
 assert.equal(packet.results[0].source,'DIRECT_STOCK_CORE');
 assert.deepEqual(JSON.parse(JSON.stringify(packet.results[0].data)),raw);
 assert.equal(control.size,0);
 body={...raw,stock:'2454'};
 await assert.rejects(ctx.fetchDayTradeCoreFallbackV932(item),/股票代號不符/);
 body={...raw,scanLiteProfile:{profile:'FULL'}};
 await assert.rejects(ctx.fetchDayTradeCoreFallbackV932(item),/模式不符/);
 body=raw;onFetch=()=>{snapshot={identity:'2026-11-30'};};
 await assert.rejects(ctx.fetchDayTradeCoreFallbackV932(item),/快照已改變/);
 ctx.dayTradeScanAbortV1=true;
 const count=calls.length;
 await assert.rejects(ctx.fetchDayTradeCoreFallbackV932(item),/補救已停止/);
 assert.equal(calls.length,count);
 assert.equal(control.size,0);
});

test('daytrade circuits isolate CORE and FULL sources and distinguish retryable from permanent failures',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
 const classification=html.slice(html.indexOf('function dayTradeTransportFailureV933('),html.indexOf('function dayTradeEmptyTextV377739('));
 const circuit=html.slice(html.indexOf('function isDayTradeResourceLimitV41('),html.indexOf('async function runDayTradeScanV1('));
 const ctx=vm.createContext({DAYTRADE_RESOURCE_BREAKER_LIMIT_V41:4});
 vm.runInContext(classification+circuit,ctx);
 const cases=[
  ['Worker exceeded CPU time limit.','CPU_LIMIT',false],['worker_exceeded_resources','RESOURCE_LIMIT',false],
  ['HTTP 429','RATE_LIMIT',true],['Failed to fetch','UPSTREAM_ERROR',true],['網路逾時','NETWORK_TIMEOUT',true],
  ['CORS policy','CORS_ERROR',false],['歷史日K不足','INSUFFICIENT_HISTORY',false],
  ['股票代號不符','SYMBOL_MISMATCH',false],['個股日期不同','DATE_MISMATCH',false],
  ['欄位不完整','CONTRACT_MISMATCH',false],['DATA_INVALID','INVALID_DATA',false],['無法辨識','UNKNOWN_ERROR',false]
 ];
 for(const [message,code,retryable] of cases){
  const error=new Error(message);
  assert.equal(ctx.dayTradeTransportFailureV933(error),code,message);
  assert.equal(ctx.dayTradeRetryableV377739(error),retryable,message);
 }
 const proxy=ctx.createDayTradeResourceCircuitV933(),alternate=ctx.createDayTradeResourceCircuitV933();
 for(let i=0;i<3;i++){assert.ok(proxy.allow());proxy.observe(new Error('Cloudflare 1102'));}
 proxy.observe(null);
 for(let i=0;i<4;i++){assert.ok(proxy.allow());proxy.observe(new Error('CPU_LIMIT'));}
 assert.deepEqual({...proxy.stats()},{opened:true,attempts:7,streak:4});
 for(let i=0;i<169;i++)assert.equal(proxy.allow(),false);
 assert.equal(alternate.allow(),true);
 alternate.observe(new Error('HTTP 429'));
 assert.equal(alternate.stats().streak,0);
 assert.equal(ctx.dayTradeRetryableV377739({message:'HTTP 503',retryable:false}),false);
});

test('verified liquidity exclusions balance the scan audit while resource failures stay pending',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
 const start=html.indexOf('function dayTradeAuditV377736(');
 const stop=html.indexOf('function dayTradeSummaryLinesV377736(',start);
 const ctx=vm.createContext({});
 vm.runInContext(html.slice(start,stop),ctx);
 const outcomes=new Map([
  ['5274',{status:'BASE_FILTER',fetched:true}],
  ['2330',{status:'SCORE_LOW',fetched:true}],
  ['5347',{status:'RETRY',failureCode:'CPU_LIMIT',fetched:false}],
  ['6614',{status:'DATA',failureCode:'INSUFFICIENT_HISTORY',fetched:false}]
 ]);
 const audit=ctx.dayTradeAuditV377736(outcomes,5);
 assert.equal(audit.countsBalanced,true);
 assert.equal(audit.baseFilterSkipped,1);
 assert.equal(audit.success,2);
 assert.equal(audit.done,3);
 assert.equal(audit.pending,2);
 assert.equal(audit.retryPending,1);
 assert.equal(audit.dataSkippedCount,1);
});

test('FULL enrichment honors the existing two-request limit and keeps candidate order',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
 const start=html.indexOf('async function enrichDayTradeFullBySourceV933(');
 const end=html.indexOf('function dayTradeRiskLabelV1(',start);
 let active=0,maxActive=0;
 const ctx=vm.createContext({
  dayTradeScanAbortV1:false,DAYTRADE_R11_POLICY:{concurrency:2},
  document:{getElementById:()=>({value:'all'})},
  createDayTradeResourceCircuitV933:()=>({allow:()=>true,observe(){},stats:()=>({opened:false})}),
  isCompleteFullAnalysisV40:(data,code)=>data.stock===code,
  fetchDeepBatchViaMarketWorkerV3768:async ([item],profile,options)=>{
   assert.equal(profile,'FULL');assert.equal(options.maxAttempts,1);
   active++;maxActive=Math.max(maxActive,active);
   await new Promise(resolve=>setTimeout(resolve,item.code==='2330'?20:1));
   active--;
   return {results:[{ok:true,code:item.code,data:{stock:item.code,verified:true}}]};
  }
 });
 vm.runInContext(html.slice(start,end),ctx);
 const codes=['2330','2317','5347'];
 const candidates=codes.map(stock=>({report:{stock}}));
 const summary=await ctx.enrichDayTradeFullBySourceV933(candidates);
 assert.equal(summary.success,3);
 assert.equal(summary.failed+summary.pending,0);
 assert.equal(maxActive,2);
 assert.deepEqual(candidates.map(c=>c.report.stock),codes);
 assert.ok(candidates.every(c=>c.decisionEnrichedV39B12===true));
});
