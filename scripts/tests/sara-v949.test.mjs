import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LIQUIDITY_V957} from '../../strategy-liquidity-v957.mjs';
import {saraRanking} from '../../sara-ranking-v949.mjs';
import {pattern} from '../pattern-v948.mjs';
import {parse,mainKeyboard,callbackCommand} from '../../telegram-bot/core.mjs';
import {saraText,saraChunks,appendSara,loadSara} from '../../telegram-bot/sara-v949.mjs';
import {htmlChunks} from '../../telegram-bot/transport-v930.mjs';
const date='2026-12-11',snapshotHash='a'.repeat(64);
const bars=JSON.parse(readFileSync(new URL('../../data/research/'+date+'/6556.json',import.meta.url))).canonicalBars;
const s=pattern(bars,date),prices=[],data={date,version:948,revision:2,snapshotHash,liquidityPolicy:LIQUIDITY_V957.version,rows:{}};
for(let i=0;i<100;i++){
 const code=String(1000+i),points=[92,83,72,54][i%4];
 prices.push({code,close:s.close,name:'測試'+code,volume:1000000,volumeUnit:'shares'});
 data.rows[code]={...s,liquidityV957:{status:'PASS',pass:true,policy:LIQUIDITY_V957.version,metrics:{todayLots:1000,prior5AverageLots:1000}},score:points,parts:s.parts.with(0,Math.max(0,points-74)).with(1,points===54?0:10).with(2,points===54?5:points===72?13:15)};
}
const market={tradeDateIso:date,marketCoverageReady:true,rows:prices.reverse(),counts:{totalRows:100},contentSha256:snapshotHash};
test('three independent caps, tie order, no leakage or duplicate report, Telegram callback',async()=>{
 const b=saraRanking(data,market,date);
 assert.deepEqual(b.groups.map(g=>[g.grade,g.total,g.rows.length]),[['S',25,20],['A',25,20],['B',25,20]]);
 assert.deepEqual(b.groups.map(g=>g.rows.at(-1).code),['1076','1077','1078']);
 for(const q of ['/s9','/s9@mybot','/strategy 9','沙拉型態','莎拉型態','/sara'])assert.deepEqual(parse(q),{type:'strategy',number:9});
 assert.ok(mainKeyboard.inline_keyboard.flat().some(x=>x.text==='沙拉型態（多）'&&callbackCommand(x.callback_data)==='/s9'));
 const board=await loadSara(date,async()=>Response.json(market),data);
 const header='同日正式榜單：8/8 套已核驗｜全市場完整：2/8 套';
 const text=appendSara(header,board,date);
 assert.match(text,/9\/9 套已核驗｜全市場完整：3\/9/);
 assert.equal(appendSara(text,board,date),text);
 assert.equal(text.match(/^\d+\. /gm).length,60);
 assert.doesNotMatch(text,/1080|1081|1082|1003/);
 const chunks=saraChunks(appendSara('x'.repeat(4050),b,date),htmlChunks);
 assert.ok(chunks.length>=2&&chunks.length<=4);assert.ok(chunks.every(x=>x.length<=4096));
 assert.deepEqual(chunks.slice(1).flatMap(part=>part.match(/^\d+\. .*$/gm)||[]),saraText(b,date).match(/^\d+\. .*$/gm));
});
test('empty groups are explicit, stale and mixed snapshots never produce ranks',()=>{
 const few={...data,rows:{1003:data.rows[1003]}};
 const board=saraRanking(few,market,date);assert.equal(board.complete,false);
 assert.equal(saraText(board,date).match(/無符合個股/g).length,3);
 for(const x of [{...data,rows:{}},{...data,date:'2026-12-10'},{...data,snapshotHash:'b'.repeat(64)},{...few,rows:{1003:{...s,close:99}}}])
  assert.equal(saraRanking(x,market,date),null);
});

test('V9.57 filters before grade cap and keeps missing liquidity separate',()=>{
 const sample=structuredClone(data);
 sample.rows['1000'].liquidityV957={status:'FAIL',pass:false};
 delete sample.rows['1001'].liquidityV957;
 const b=saraRanking(sample,market,date);
 assert.equal(b.liquidityExcluded,1);assert.equal(b.liquidityPending,1);assert.equal(b.complete,false);
 assert.equal(b.groups[0].total,24);assert.ok(!b.groups[0].rows.some(r=>r.code==='1000'));
 assert.equal(b.groups[0].rows.at(-1).code,'1080');
 assert.equal(saraRanking({...sample,liquidityPolicy:null},market,date),null);
});
