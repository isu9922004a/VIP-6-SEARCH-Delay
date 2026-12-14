import assert from 'node:assert/strict';
import test from 'node:test';
import {fetchInstitutionReceipt} from '../v935-chips-source-retry.mjs';
test('a delayed body after HTTP 200 uses the same official URL and bounded retries',async()=>{
 let fetched=0,consumed=0,notices=0;
 const url='https://www.tpex.org.tw/www/zh-tw/insti/dailyTrade';
 const value=await fetchInstitutionReceipt(url,{
  fetcher:async requested=>{assert.equal(requested,url);fetched++;return new Response('{"stat":"ok"}');},
  sleep:async()=>{},onRetry:()=>notices++,
  consume:async response=>{if(++consumed===1)throw new DOMException('body timed out','TimeoutError');return response.json();}
 });
 assert.deepEqual(value,{stat:'ok'});assert.deepEqual([fetched,consumed,notices],[2,2,1]);
});
test('body failures stop after three tries and never produce a receipt',async()=>{
 let fetched=0;
 await assert.rejects(fetchInstitutionReceipt('https://www.tpex.org.tw/data',{
  fetcher:async()=>{fetched++;return new Response('{}');},sleep:async()=>{},
  consume:async()=>{throw new DOMException('body timed out','TimeoutError');}
 }),/body timed out/);
 assert.equal(fetched,3);
});
