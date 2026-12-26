import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {entryFromBars,evaluateEntry,openingCheck} from '../../entry-guard.mjs';
import {buildEntryBoard,loadEntryBoard} from '../../entry-board.mjs';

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

test('ATR uses exactly 26 sessions, leaving the original 24-session guard intact',()=>{
  const b=Array.from({length:27},(_,i)=>({...prior[0],date:'2026-12-'+String(i+1).padStart(2,'0')}));
  b[0].open=-1; // Before the volatility window
  b[2].high=120; // Included in ATR, outside of the entry rule inputs
  const {atr14,atrPct,...entry}=entryFromBars(b);
  const {atr14:shortAtr,atrPct:shortPct,...original}=entryFromBars(b.slice(-24));
  assert.deepEqual(entry,original);
  assert.equal(shortAtr,2);
  assert.equal(atr14,Number((2+20/14*(13/14)**11).toFixed(4)));
  assert.equal(atrPct,Number(((2+20/14*(13/14)**11)*100/99).toFixed(4)));
  for(let i=6;i<15;i++){
    const g=entryFromBars([...b.slice(-i,-1),{...b.at(-1),high:99.5}]);
    assert.equal(g.atr14,null);
    assert.equal(g.atrPct,null);
    assert.equal(g.watch,false);
  }
  assert.deepEqual(entryFromBars(b,{skipAtr:true}),{...original,atr14:null,atrPct:null});
});
test('old, malformed or conflicting optional ATR never changes admission',()=>{
  const market={rows:[{...base,code:'2385',name:'群光',market:'TWSE'}]};
  const admission={records:{2385:{swing:{pass:true,reasons:[]},historySha256:'hash'}}};
  const record={entryGuard:scan(),market:'TWSE',sha256:'hash',sameVolume:true,state:'ALIGNED'};
  delete record.entryGuard.atr14;
  delete record.entryGuard.atrPct;
  const rows=[],release={records:{2385:record},sources:{TWSE:[{rows}]}};
  const board=()=>buildEntryBoard(market,admission,release);
  const original=board();
  assert.equal(original.totals.checked,1);
  for(const value of [0,NaN,-1,'2',Infinity]){
    record.entryGuard.atr14=value;
    assert.deepEqual(board(),original);
  }
  record.entryGuard.atr14=2;
  assert.equal(board().rows[0].guard.atr14,2);
  record.atr14=4;
  assert.deepEqual(board(),original);
  record.atr14=2;
  rows.push([base.date,'2385']);
  assert.deepEqual(board(),original);
  rows.pop();
  admission.records[2385].swing.pass=false;
  assert.equal(board().rows[0].guard,null);
  assert.equal(board().rows[0].atr14,2);
  record.state='EX_RIGHTS';
  assert.equal(board().rows[0].atr14,undefined);
});
