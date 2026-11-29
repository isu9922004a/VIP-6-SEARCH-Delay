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
 assert.deepEqual(packet.results[0].data,raw);
 assert.equal(control.size,0);
 body={...raw,stock:'2454'};
 await assert.rejects(ctx.fetchDayTradeCoreFallbackV932(item),/模式或股票代號不符/);
 body={...raw,scanLiteProfile:{profile:'FULL'}};
 await assert.rejects(ctx.fetchDayTradeCoreFallbackV932(item),/模式或股票代號不符/);
 body=raw;onFetch=()=>{snapshot={identity:'2026-11-30'};};
 await assert.rejects(ctx.fetchDayTradeCoreFallbackV932(item),/快照已改變/);
 ctx.dayTradeScanAbortV1=true;
 const count=calls.length;
 await assert.rejects(ctx.fetchDayTradeCoreFallbackV932(item),/補救已停止/);
 assert.equal(calls.length,count);
 assert.equal(control.size,0);
});

test('daytrade direct CORE network breaker keeps alternate proxy available and classifies resource errors',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
 const start=html.indexOf('function isDayTradeResourceLimitV41('),end=html.indexOf('async function runDayTradeScanV1(',start);
 assert.ok(start>=0&&end>start);
 const ctx=vm.createContext({});
 vm.runInContext(html.slice(start,end),ctx);
 for(const e of ['Worker exceeded resource limits','worker_exceeded_resources','Cloudflare 1102','CPU_LIMIT','資源超限'])assert.equal(ctx.isDayTradeResourceLimitV41(e),true,e);
 for(const e of ['HTTP 429','股票資料不足','HTTP 404'])assert.equal(ctx.isDayTradeResourceLimitV41(e),false,e);
 const guard=ctx.createDayTradeCoreRecoveryGuardV932();
 for(const e of [new Error('Failed to fetch'),new Error('Load failed')]){assert.equal(guard.allow(),true);guard.observe(e);}
 assert.equal(guard.allow(),true);guard.observe(null);
 for(let i=0;i<3;i++){assert.equal(guard.allow(),true);guard.observe(new Error('network error'));}
 for(let i=0;i<261;i++)assert.equal(guard.allow(),false);
 assert.deepEqual(JSON.parse(JSON.stringify(guard.stats())),{attempts:6,skipped:261,blocked:true,consecutiveNetworkFailures:3});
 const separate=ctx.createDayTradeCoreRecoveryGuardV932();assert.equal(separate.allow(),true);
 separate.observe(new Error('HTTP 404'));assert.equal(separate.stats().consecutiveNetworkFailures,0);
});

test('daytrade first pass changes route only after repeated resource failures and preserves alternate recovery',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const html=fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8');
 const start=html.indexOf('function isDayTradeResourceLimitV41('),end=html.indexOf('async function runDayTradeScanV1(',start);
 assert.ok(start>=0&&end>start);
 const ctx=vm.createContext({});
 vm.runInContext(html.slice(start,end),ctx);
 const g=ctx.createDayTradeCoreRecoveryGuardV932(),r=ctx.createDayTradeFirstPassRouteV932(g);
 const batch=[{code:'2330'}],resource=new Error('Worker exceeded resource limits');
 for(let i=0;i<2;i++){r.observeProxy(resource);assert.equal(r.useDirect(batch),false);}
 r.observeProxy(null);r.observeProxy(resource);assert.equal(r.useDirect(batch),false);
 r.observeProxy(resource);r.observeProxy(resource);
 assert.equal(r.useDirect([...batch,{code:'2317'}]),false);
 assert.equal(r.useDirect(batch),true);assert.equal(r.alreadyTried('2330'),true);
 r.observeDirect(null);assert.equal(r.useDirect([{code:'2317'}]),true);
 r.observeDirect(new Error('HTTP 429'));assert.equal(r.useDirect(batch),false);
 r.observeProxy(resource);r.observeProxy(resource);r.observeProxy(new Error('HTTP 429'));assert.equal(r.useDirect(batch),false);
 for(let i=0;i<3;i++)r.observeProxy(resource);
 for(let i=0;i<3;i++){assert.equal(r.useDirect(batch),true);r.observeDirect(new Error('Failed to fetch'));}
 assert.equal(r.useDirect(batch),false);assert.equal(g.stats().blocked,true);
 assert.equal(r.alreadyTried('2454'),false);assert.equal(r.stats().directAttempts,5);
});
