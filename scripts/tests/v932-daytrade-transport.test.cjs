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

