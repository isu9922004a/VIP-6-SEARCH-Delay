import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchInstitutionReceipt} from '../v935-chips-source-retry.mjs';

const url='https://www.tpex.org.tw/official';
function fixture(statuses,headers={}){
 const attempts=[],retries=[],delays=[];
 const run=()=>fetchInstitutionReceipt(url,{
  fetcher:async (u,o)=>{attempts.push({u,o});return new Response('x',{status:statuses[attempts.length-1],headers});},
  sleep:async ms=>delays.push(ms),
  onRetry:x=>retries.push(x),
 });
 return {run,attempts,retries,delays};
}
test('transient HTTP 525 is retried with backoff at most three times on the same origin',async()=>{
 const x=fixture([525,525,200]);
 assert.equal((await x.run()).status,200);
 assert.deepEqual(x.delays,[2500,5000]);
 assert.ok(x.attempts.every(a=>a.u===url&&a.o.redirect==='error'));
 const y=fixture([525,525,525]);
 assert.equal((await y.run()).status,525);
 assert.equal(y.attempts.length,3);
});
test('missing data and long upstream Retry-After are not retried',async()=>{
 const x=fixture([404]);assert.equal((await x.run()).status,404);assert.equal(x.attempts.length,1);
 const y=fixture([429],{'Retry-After':'60'});assert.equal((await y.run()).status,429);assert.equal(y.attempts.length,1);
 const z=fixture([429,200],{'Retry-After':'8'});assert.equal((await z.run()).status,200);assert.deepEqual(z.delays,[8000]);
});
