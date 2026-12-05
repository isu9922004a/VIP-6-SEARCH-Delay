import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
import {pushMode,pushRecipients} from './owner-push-v935.mjs';
import {allowed} from './core.mjs';
const clock='2026-12-04T10:00:00.000Z',date='2026-12-04';
const env={OWNER_TEST_PUSH:'1',OWNER_TEST_PUSH_CHAT_ID:'101',OWNER_TEST_PUSH_DATE:date,
  TELEGRAM_BOT_TOKEN:'fixture-only',TELEGRAM_WEBHOOK_SECRET:'fixture-only',TELEGRAM_CHAT_IDS:'101,102,101',ALLOW_FULL_PUSH:'0'};
test('private test defaults off; exact recipient and date, rejects additional recipients and full simultaneous mode',()=>{
 const get=(patch={},day=date,minute=1080)=>pushRecipients(pushMode({...env,...patch},allowed),{date:day,minute});
 assert.deepEqual(get(),['101']);
 assert.deepEqual(get({},'2026-12-07'),[]);
 assert.deepEqual(get({},date,1079),[]);
 for(const patch of [{OWNER_TEST_PUSH_CHAT_ID:'101,102'},{OWNER_TEST_PUSH_CHAT_ID:'999'},{OWNER_TEST_PUSH_DATE:'2026-02-30'},
   {ALLOW_FULL_PUSH:'1'},{OWNER_TEST_PUSH:'0'},{OWNER_TEST_PUSH:'typo'},{ALLOW_FULL_PUSH:undefined}])
   assert.deepEqual(get(patch),[]);
 assert.deepEqual(get({OWNER_TEST_PUSH:'0',ALLOW_FULL_PUSH:'1'}),['101','102']);
});
test('actual Cron entry queues one private chat only; health never reveals ID or date',async t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date(clock)});
 const routed=[];
 const e={...env,TELEGRAM_STATE:{idFromName:id=>id,get:id=>({fetch:async(_u,o)=>{
   routed.push([id,JSON.parse(o.body).id]);return new Response('ok');
 }})}};
 const pending=[],ctx={waitUntil:p=>pending.push(p)};
 await worker.scheduled({scheduledTime:Date.now()-24*60*60*1000},e,ctx);
 assert.deepEqual(routed,[]);
 await worker.scheduled({scheduledTime:Date.now()},e,ctx);
 await Promise.all(pending);assert.deepEqual(routed,[['101','101']]);
 const status=await (await worker.fetch(new Request('https://example.com/health'),e,{})).json();
 assert.equal(status.privateTestConfigured,true);
 assert.equal(status.fullPushEnabled,false);
 assert.ok(!JSON.stringify(status).includes('101')&&!JSON.stringify(status).includes(date));
});
