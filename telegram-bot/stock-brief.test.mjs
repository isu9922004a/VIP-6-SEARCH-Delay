import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse,keyboardFor,response,callbackCommand} from './core.mjs';
import {classify,gapThreshold} from './stock-brief.mjs';

test('five states give weakness and rejection precedence over a confirmed scenario',()=>{
 const good={verified:true,ready:true,confirmed:true};
 assert.match(classify(good),/🟢 條件符合/);
 assert.match(classify({...good,weak:true,caution:true}),/🔴 轉弱警戒/);
 assert.match(classify({...good,caution:true}),/🟠 暫不追價/);
 assert.match(classify({...good,blocked:true}),/🟠 暫不追價/);
 assert.match(classify({...good,confirmed:false}),/🟡 等待確認/);
 assert.match(classify({...good,verified:false,weak:true}),/⚪ 資料不足/);
 assert.match(classify({...good,ready:false}),/⚪ 資料不足/);
});
test('next valid ordinary share tick clears the +3% threshold',()=>{
 for(const [c,o] of [[97,100],[24.25,25],[9.99,10.3],[495,510],[999,1030],[100,103],[0,null]])assert.equal(gapThreshold(c),o);
});
test('detail callback paths are explicit and confined to the requested stock',()=>{
 for(const tab of ['tech','chips','plan','risk']){
  const action='/detail 2385 '+tab;
  assert.equal(callbackCommand(action),action);
  assert.deepEqual(parse(action),{type:'stock',code:'2385',tab});
 }
 for(const invalid of ['/detail 2385 bogus','/detail ../2 risk','/detail 2385 plan xyz','/detail 2385 risk\n/subscribe'])assert.equal(callbackCommand(invalid),null);
});
test('stock and name summaries share keyboard and refuse missing price evidence',async t=>{
 const read=path=>readFile('data/'+path);
 const m=JSON.parse(await read('market/latest.json'));
 const fixture=JSON.parse(await read('price-check/latest.json'));
 if(m.tradeDateIso!=='2026-12-24'||fixture.snapshotHash!==m.contentSha256)return t.skip('historical snapshot has rolled forward');
 const query=async(text,noReceipt=false)=>{
  const cmd=parse(text),fetcher=async u=>{
   const key=new URL(u).pathname.split('/data/')[1];
   if(!key||noReceipt&&key==='price-check/latest.json')return new Response(null,{status:404});
   try{return new Response(await read(key));}catch{return new Response(null,{status:404});}
  };
  const out=await response(cmd,fetcher,new Date(m.tradeDateIso+'T12:00Z'));
  return {out,buttons:keyboardFor(cmd).inline_keyboard.flat()};
 };
 const a=await query('群光');
 assert.equal(a.out,(await query('2385')).out);
 assert.ok(a.out.length<600);
 assert.match(a.out,/🟠 暫不追價.*前次突破失敗/);
 assert.match(a.out,/97\.90.*\n.*96\.40.*失守.*站回/);
 assert.match(a.out,/1\.03 倍，接近平均/);
 assert.match(a.out,/96\.30～96\.50/);
 assert.doesNotMatch(a.out,/101\.50|NaN|undefined|上漲力道比昨天強/);
 for(const tab of ['tech','chips','plan','risk'])assert.ok(a.buttons.some(b=>b.callback_data==='/detail 2385 '+tab));
 const r=await query('/detail 2385 risk');
 assert.match(r.out,/近 10 日缺口｜沒有/);
 assert.ok(r.buttons.some(b=>b.callback_data==='/stock 2385'));
 const pending=await query('2385',true);
 assert.match(pending.out,/⚪ 資料不足/);
 assert.doesNotMatch(pending.out,/97\.90|開高|條件符合/);
});

test('unverified partial reports stop at a plain notice and simulations return to the stock',async()=>{
 const {partialNotice}=await import('./stock-brief.mjs');
 const text=partialNotice(parse('3158'),{code:'STOCK_PARTIAL_UNVERIFIED:3158'});
 assert.match(text,/3158.*⚪ 資料不足/);
 assert.doesNotMatch(text,/STOCK_|條件符合/);
 assert.equal(partialNotice(parse('/daily'),{code:'STOCK_PARTIAL_UNVERIFIED:3158'}),null);
 assert.ok(keyboardFor(parse('/entry 2385 100')).inline_keyboard.flat().some(b=>b.callback_data==='/stock 2385'));
});
