import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse,callbackCommand,keyboardFor,response} from './core.mjs';
import {entryReply} from './entry-menu.mjs';
const read=p=>readFile(p,'utf8');
test('open simulation accepts only valid codes and finite positive prices; buttons stay local',()=>{
  assert.deepEqual(parse('/entry@mybot 2385 100.50'),{type:'entry',code:'2385',open:100.5});
  assert.equal(parse('隔日防追高').type,'entry');
  assert.equal(parse('/entry 2385 -90').type,'entry_usage');
  assert.equal(parse('/entry 2385 0').type,'entry_usage');
  assert.equal(callbackCommand('/entry ../../x'),null);
  assert.equal(callbackCommand('/entry 2385'),'/entry 2385');
  assert.equal(callbackCommand('/breadth'),'/breadth');
  assert.ok(keyboardFor(parse('/stock 2385')).inline_keyboard.flat().find(x=>x.callback_data==='/entry 2385'));
});
test('price board cannot substitute stale dates or use malformed data',async()=>{
  const result=await entryReply(parse('/entry 2385 100'),read,new Date('2100-01-01'));
  assert.match(result,/尚未核驗/);
  assert.doesNotMatch(result,/開高達|前高|元/);
  assert.match(await response(parse('/breadth'),async()=>new Response('{}')),/尚未核驗/);
});
test('Telegram and website use the same covered stocks, dates and risk thresholds',async()=>{
  const market=JSON.parse(await read('data/market/latest.json')),now=new Date(market.tradeDateIso+'T10:00Z');
  const check=JSON.parse(await read('data/price-check/latest.json'));
  const reply=cmd=>entryReply(parse(cmd),read,now);
  if(market.contentSha256!==check.snapshotHash)return assert.match(await reply('/entry'),/尚未核驗/);
  const board=await reply('/breadth');
  assert.match(board,/產業突破分布/);assert.ok(board.includes(check.date));
  const e=Object.entries(check.records).find(([,r])=>r.entryGuard&&r.sameVolume&&r.entryGuard.breakout);
  if(!e)return;
  const [code,{entryGuard:g}]=e;
  assert.match(await reply('/entry '+code+' '+Number((g.close*1.03).toFixed(5))),/開高達 3%/);
  assert.match(await reply('/entry '+code+' '+Number((g.priorHigh*.99).toFixed(5))),/失守前高/);
});
