import test from 'node:test';
import assert from 'node:assert/strict';
import {parseChanges,changesCallback,changesKeyboard,changesButton,changesHelp,changesReply} from './changes-menu.mjs';
import {parse,response,callbackCommand,keyboardFor,commands,help,mainKeyboard} from './core.mjs';
import {authorizedUpdate} from './worker.mjs';
import {htmlChunks} from './transport-v930.mjs';

test('independent daily-change command and buttons stay strict and do not replace existing paths',()=>{
 assert.deepEqual(parse('/changes'),{type:'changes',tab:'overview',page:1});
 assert.deepEqual(parse('/changes@StoneBot strategy 4'),{type:'changes',tab:'strategy',page:4});
 assert.deepEqual(parse('/changes 2385'),{type:'changes',tab:'overview',code:'2385',page:1});
 assert.deepEqual(parse('法人方向變化'),{type:'changes',tab:'chips',page:1});
 assert.deepEqual(parse('重要事件提醒'),{type:'changes',tab:'events',page:1});
 for(const input of ['/changes strategy 0','/changes strategy 5','/changes chips 2','/changes ../../x','/changes 2385 extra','/changes strategy 9999'])assert.equal(parse(input).type,'changes_help',input);
 for(const input of ['/changes','/changes strategy','/changes strategy 1','/changes strategy 4','/changes chips','/changes events','/changes 2385']){
  assert.equal(changesCallback(input),true,input);assert.equal(callbackCommand(input),input);
 }
 for(const input of ['/changes strategy 0','/changes strategy 5','/changes chips 2','/changes\n/subscribe','/changes@StoneBot','/changes ../../x'])assert.equal(changesCallback(input),false,input);
 assert.equal(parseChanges('/stock 2385'),null);
 assert.deepEqual(parse('/stock 2385'),{type:'stock',code:'2385'});
 assert.equal(parse('/entry 2330 2120').type,'entry');
 assert.equal(parse('/forecast 2385').type,'forecast');
 assert.equal(parse('/green').type,'green');
 assert.ok(commands.some(c=>c.command==='changes'));
 assert.ok(help.includes(changesHelp));
 assert.ok(mainKeyboard.inline_keyboard.flat().some(b=>b.callback_data===changesButton.callback_data));
 assert.equal(keyboardFor(parse('/start')),mainKeyboard);
 const stock={...parse('/stock 2385'),briefCode:'2385'};
 const stockButtons=keyboardFor(stock);
 assert.ok(stockButtons.inline_keyboard.flat().some(b=>b.callback_data==='/forecast 2385'));
 assert.ok(stockButtons.inline_keyboard.flat().some(b=>b.callback_data==='/changes 2385'));
 assert.equal(changesKeyboard(stock,stockButtons),stockButtons);
 assert.equal(changesKeyboard({briefCode:'123456'},stockButtons),stockButtons);
 assert.equal(changesKeyboard({briefCode:'2385'},null),null);
 assert.equal(callbackCommand('/changes 2385'),'/changes 2385');
 const kb=keyboardFor(parse('/changes strategy 2')).inline_keyboard.flat();
 for(const b of kb)assert.equal(callbackCommand(b.callback_data),b.callback_data);
 assert.ok(kb.some(b=>b.callback_data==='/changes strategy 1'));
 assert.ok(kb.some(b=>b.callback_data==='/changes strategy 3'));
 assert.ok(!keyboardFor(parse('/changes strategy 4')).inline_keyboard.flat().some(b=>b.callback_data==='/changes strategy 5'));
 const env={TELEGRAM_CHAT_IDS:'123'};
 const cb={id:'changes',from:{id:123},message:{chat:{id:123,type:'private'}},data:'/changes strategy 2'};
 assert.equal(authorizedUpdate({update_id:1,callback_query:cb},env).text,'/changes strategy 2');
 assert.equal(authorizedUpdate({update_id:1,callback_query:{...cb,data:'/changes strategy 99'}},env),null);
});
test('unavailable or stale daily-change data says pending instead of claiming no changes',async()=>{
 let calls=0;const f=async()=>{calls++;return new Response('',{status:404});};
 const text=await response(parse('/changes'),f,new Date('2026-12-27T08:00:00Z'));
 assert.ok(calls>0);
 assert.match(text,/待核對|尚未完成核對/);
 assert.doesNotMatch(text,/^(?:新增 0 檔|退出 0 檔|沒有重要事件。)/m);
 assert.equal(htmlChunks(text).length,1);
 const before=calls;assert.match(await response(parse('/changes not-valid'),f),/\/changes/);
 assert.equal(calls,before);
});

test('real published daily change artifact reaches all Telegram report routes without full market reads',async()=>{
 const {readFile}=await import('node:fs/promises');
 const root=process.env.DAILY_CHANGES_TEST_ROOT?new URL('file://'+process.env.DAILY_CHANGES_TEST_ROOT.replace(/\/$/,'')+'/'):new URL('../',import.meta.url);
 const now=new Date('2026-12-27T15:00:00Z');
 const requests=[];
 const fake=async url=>{
  const path=new URL(url).pathname.split('/VIP-6-SEARCH-Delay/').at(-1);
  requests.push(path);
  try{return new Response(await readFile(new URL(path,root)));}catch{return new Response('',{status:404});}
 };
 const artifact=JSON.parse(await readFile(new URL('data/daily-changes/latest.json',root)));
 // This is a rolling live artifact. The dated fixture expectations only apply to
 // the launch snapshot. Future snapshots still exercise parsing/format bounds.
 const anchor=artifact.date==='2026-12-24'?now:new Date(artifact.date+'T18:00:00+08:00');
 const run=async cmd=>{
  const output=await response(parse(cmd),fake,anchor);
  assert.equal(htmlChunks(output).length,1,cmd);
  assert.match(output,/每日變動|每日變化/);
  assert.match(output,new RegExp(artifact.date));
  assert.doesNotMatch(output,/同日官方資料或比較收據尚未完成核對/);
  assert.ok(output.length<3000,cmd);
  return output;
 };
 const overview=await run('/changes');
 for(let p=1;p<=4;p++) await run('/changes strategy '+p);
 const chips=await run('/changes chips');
 const events=await run('/changes events');
 if(artifact.date==='2026-12-24'){
  assert.match(overview,/0 套可比較/);
  assert.match(overview,/首份完整基準/);
  assert.match(chips,/1539\/1958/);
  assert.match(events,/6231 系微/);
  const t=await run('/changes 5388');
  assert.match(t,/102\.5/); assert.match(t,/113 元/); assert.match(t,/先不買|先不要買/);
  const s=await run('/changes 1476');
  assert.match(s,/405\.5/);assert.match(s,/398\.5/);assert.match(s,/378\.08/);
  const unknown=await run('/changes 9999');
  assert.match(unknown,/不代表無轉向/);
  assert.doesNotMatch(unknown,/0 檔今日出現/);
 }
 assert.deepEqual([...new Set(requests)].sort(),['data/daily-changes/latest.json','data/index/TAIEX.json','data/market/research-calendar.json']);
 const stale=await response(parse('/changes'),fake,new Date('2040-01-01T01:00:00Z'));
 assert.match(stale,/尚未完成核對/);
});
