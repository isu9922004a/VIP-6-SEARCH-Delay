import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,response,keyboardFor,commands,callbackCommand,help} from './core.mjs';
import {readFile} from 'node:fs/promises';
const now=new Date('2026-12-27T12:00:00Z');
test('optional route, command and single dedicated button',async()=>{
 assert.deepEqual(parse('/forecast'),{type:'forecast',code:'TAIEX'});
 assert.deepEqual(parse('/forecast@some_bot ２３８５'),{type:'forecast',code:'2385'});
 assert.deepEqual(parse('/forecast TAIEX'),{type:'forecast',code:'TAIEX'});
 assert.deepEqual(parse('/forecast 中磊'),{type:'forecast',name:'中磊'});
 assert.deepEqual(parse('雙AI預測 中磊'),{type:'forecast',name:'中磊'});
 assert.deepEqual(parse('/forecast 台積電'),{type:'forecast',name:'台積電'});
 assert.deepEqual(parse('/forecast 大盤'),{type:'forecast',code:'TAIEX'});
 assert.deepEqual(parse('/forecast ../../'),{type:'forecast_help'});
 assert.deepEqual(parse('雙 AI 走勢預測'),{type:'forecast',code:'TAIEX'});
 assert.deepEqual(parse('2385'),{type:'stock',code:'2385'});
 assert.equal(commands.filter(c=>c.command==='forecast').length,1);
 const rows=keyboardFor(parse('/start')).inline_keyboard.filter(r=>r.some(b=>b.callback_data==='/forecast'));
 assert.deepEqual(rows,[[{text:'📈 雙 AI 走勢預測',callback_data:'/forecast'}]]);
 assert.equal(callbackCommand('/forecast'),'/forecast');
 assert.equal(callbackCommand('/forecast 5388'),'/forecast 5388');
 assert.equal(callbackCommand('/forecast ../../'),null);
 assert.ok(keyboardFor({type:'stock',code:'5388',briefCode:'5388'}).inline_keyboard.flat().some(b=>b.text==='📈 雙 AI 走勢預測'&&b.callback_data==='/forecast 5388'));
 assert.ok(keyboardFor({type:'stock_name',name:'中磊',briefCode:'5388'}).inline_keyboard.flat().some(b=>b.callback_data==='/forecast 5388'));
 assert.ok(!keyboardFor({type:'stock_name',name:'不存在'}).inline_keyboard.flat().some(b=>/^\/forecast \d{4}$/.test(b.callback_data||'')));
 assert.match(help,/\/forecast 2385/);
 assert.match(await response(parse('/forecast bad'),()=>{throw Error('unexpected fetch')},now),/\/forecast 2385/);
});
test('actual archived source, missing model not fabricated; only bounded command reads',async()=>{
 const paths=[];
 const fetcher=async url=>{
  const p=new URL(url).pathname.split('/VIP-6-SEARCH-Delay/')[1];paths.push(p);
  if(p.startsWith('data/timesfm/'))return new Response('',{status:404});
  try{return new Response(await readFile(new URL('../'+p,import.meta.url)));}catch{return new Response('',{status:404});}
 };
 const result=await response(parse('/forecast 2385'),fetcher,now);
 assert.match(result,/2385.*雙 AI 走勢預測/);
 assert.match(result,/暫不列價|暫不預測/);
 assert.doesNotMatch(result,/中間值 [0-9]/);
 assert.ok(paths.includes('data/timesfm/receipts/2385.json'));
 assert.ok(paths.every(p=>!p.startsWith('data/kronos-future/')));
 assert.ok(paths.length<=6);
 const named=await response(parse('/forecast 群光'),fetcher,now);
 assert.equal(named,result);
 const unmatched=await response(parse('/forecast 不存在的公司'),fetcher,now);
 assert.match(unmatched,/找不到唯一符合/);
 const previous=paths.length;
 await response(parse('/help'),fetcher,now);
 assert.equal(paths.length,previous);
});
test('old date cannot display second model, and does not fetch a receipt',async()=>{
 const paths=[];
 const fetcher=async url=>{
  const p=new URL(url).pathname.split('/VIP-6-SEARCH-Delay/')[1];paths.push(p);
  try{return new Response(await readFile(new URL('../'+p,import.meta.url)));}catch{return new Response('',{status:404});}
 };
 const result=await response(parse('/forecast'),fetcher,new Date('2026-12-28T08:00:00Z'));
 assert.match(result,/2026-12-28/); assert.match(result,/暫不列價/);
 assert.equal(paths.length,1);
});
