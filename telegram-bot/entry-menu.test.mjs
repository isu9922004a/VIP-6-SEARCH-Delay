import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {parse,callbackCommand,keyboardFor,response} from './core.mjs';
import {loadEntryBoard} from '../entry-board.mjs';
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

test('size with a code uses optional verified ATR and falls back to the same arithmetic on missing data',async()=>{
 const cmd=parse('/size@mybot 2385 97 95.1 10000');
 assert.deepEqual(cmd,{type:'size',code:'2385',entry:97,stop:95.1,riskBudget:10000});
 const plain=await entryReply(cmd,async()=>{throw Error('offline');});
 assert.match(plain,/最多約 5,263 股（5 張 263 股）/);
 assert.doesNotMatch(plain,/ATR|洗出/);
});
test('entry and size share the price release, keeping legacy stocks and skipping ex-rights ATR',async t=>{
 const {contentSha256,...release}=JSON.parse(await read('data/price-check/latest.json'));
 const now=new Date(release.date+'T10:00Z');
 const market=JSON.parse(await read('data/market/latest.json'));
 if(release.snapshotHash!==market.contentSha256)return t.skip('price release is being updated');
 const {rows}=await loadEntryBoard(read,now);
 const code=rows.find(r=>r.code==='2385'&&r.guard)?.code??rows.find(r=>r.guard)?.code;
 const record=release.records[code],g=record?.entryGuard;
 if(!g)return t.skip('no covered stock');
 const reply=async cmd=>{
  const hash=createHash('sha256').update(JSON.stringify(release)).digest('hex');
  const text=JSON.stringify({...release,contentSha256:hash});
  return entryReply(parse(cmd),p=>p==='data/price-check/latest.json'?text:read(p),now);
 };
 const entry='/entry '+code+' '+g.close,size='/size '+code+' 97 95.1 10000';
 delete record.atr14;
 delete g.atr14;
 const old=await reply(entry);
 assert.match(old,/假設開盤/);
 assert.doesNotMatch(old,/ATR/);
 assert.doesNotMatch(await reply(size),/ATR/);
 record.atr14=g.atr14=3.0098;
 const withAtr=await reply(entry);
 assert.equal(withAtr.replace(/日均波動 ATR[^\n]+\n/,''),old);
 assert.match(withAtr,/日均波動 ATR\(14\) 3\.01 元/);
 if(code==='2385'&&g.close===97)assert.match(withAtr,/3\.1%・適中）｜2×ATR 參考 90\.98 元/);
 assert.match(await reply(size),/最多約 5,263 股[\s\S]*0\.6 倍 ATR.*洗出/);
 delete record.entryGuard;
 assert.match(await reply(size),/0\.6 倍 ATR.*洗出/);
 record.entryGuard=g;
 record.state='EX_RIGHTS';
 assert.doesNotMatch(await reply(entry),/ATR/);
 assert.doesNotMatch(await reply(size),/ATR/);
});
