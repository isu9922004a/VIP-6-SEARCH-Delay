import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {entryFromBars,evaluateEntry,openingCheck} from '../../entry-guard.mjs';
import {loadEntryBoard} from '../../entry-board.mjs';

const prior=Array.from({length:5},(_,i)=>({date:'2026-12-0'+(i+1),high:100,close:99,open:99,low:98,volume:1000}));
const base={date:'2026-12-07',open:100,high:102,close:101,low:99,volume:1200};
const scan=(patch,options)=>entryFromBars([...prior,{...base,...patch}],options);
test('strict prior-high comparison does not impose a breakout on pullbacks',()=>{
  assert.equal(scan().breakout,true);
  assert.equal(scan().watch,false);
  assert.equal(scan({close:100}).watch,true);
  assert.equal(scan({close:99.5}).breakout,false);
  const pullback={open:99,close:99.5,high:99.8};
  assert.equal(scan(pullback).watch,false);
  assert.equal(scan(pullback,{requireBreakout:true}).watch,true);
  assert.equal(scan({date:prior.at(-1).date}).watch,true);
  assert.equal(scan({close:103}).watch,true);
});
test('a weak close, volume-backed wick or heat moves the signal to observation',()=>{
  const a={high:105,close:101,priorHigh:100,position:.6,wick:.4,volumeRatio:1.5};
  assert.deepEqual(evaluateEntry(a).reasons,['放量長上影']);
  assert.equal(evaluateEntry({...a,volumeRatio:1.49}).watch,false);
  for(const patch of [{position:.5999},{redFlag:true},{failedDefense:true},{hot:true}]){
    assert.equal(evaluateEntry({...a,volumeRatio:1,...patch}).watch,true);
  }
});
test('next open threshold is inclusive, lost support only applies after a close through resistance',()=>{
  assert.equal(openingCheck(scan(),104.029).watch,false);
  assert.equal(openingCheck(scan(),104.03).watch,true);
  assert.equal(openingCheck(scan(),100).watch,false);
  assert.equal(openingCheck(scan(),99.99).watch,true);
  assert.equal(openingCheck(scan({close:100}),100).watch,true);
  assert.equal(openingCheck(scan({open:99,high:99.5,close:99}),98).watch,false);
  for(const value of [null,NaN,'102',0,Infinity])assert.equal(openingCheck(scan(),value),null);
});
test('screen and market breadth bind to the exact completed snapshot and reject modified market data',async()=>{
  const read=p=>readFile(p,'utf8');
  const m=JSON.parse(await read('data/market/latest.json')),now=new Date(m.tradeDateIso+'T10:00Z');
  const publication=await read('data/price-check/latest.json').then(JSON.parse).catch(()=>null);
  if(publication?.snapshotHash!==m.contentSha256){
    await assert.rejects(loadEntryBoard(read,now),/GUARD|LIQUIDITY/);
    return;
  }
  const b=await loadEntryBoard(read,now);
  assert.equal(b.rows.length,m.rows.length);
  assert.equal(b.totals.clean,b.groups.reduce((s,g)=>s+g.clean,0));
  assert.ok(b.rows.filter(r=>r.clean).every(r=>r.close>r.guard.priorHigh&&!r.guard.watch));
  m.rows[0].close=999;
  await assert.rejects(loadEntryBoard(path=>path==='data/market/latest.json'?JSON.stringify(m):read(path),now),/MARKET/);
  await assert.rejects(loadEntryBoard(read,new Date('2100-01-01')),/SESSION/);
});
