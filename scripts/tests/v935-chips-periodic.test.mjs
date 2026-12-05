import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import math from '../../chips-flow-math-v930.js';
import {assembleChipPeriods,periodPoints,loadChipPeriods} from '../../chips-periodic-v935.mjs';
const read=async name=>JSON.parse(await fs.readFile(name,'utf8'));
const manifest=await read('data/chips/manifest.json');
const sector=await read('data/chips/'+manifest.files.sector.path);
const stock=await read('data/chips/'+manifest.files.stocks.path);
test('real official snapshots reproduce all 1/5/20-day sector totals and validate all 5 window date anchors',()=>{
  const d=assembleChipPeriods(sector,stock);
  for(const n of [1,3,5,10,20]){
    const r=periodPoints(d,n,math);assert.equal(r.date,sector.tradeDate);assert.equal(r.start,sector.dates.at(-n));assert.equal(r.points.length,sector.sectors.length);
    assert.ok(r.points.every(x=>Number.isFinite(x.net)&&Number.isFinite(x.accel)));
  }
  const check=periodPoints(d,5,math);
  for(const baseline of sector.sectors){
    const x=check.points.find(row=>row.name===baseline.name);
    assert.ok(Math.abs(x.net-baseline.net5dYi)<1e-8);assert.equal(x.quadrant,baseline.quadrant);
  }
  assert.ok(periodPoints(d,20,math).points.every(x=>x.accel===0&&x.quadrant==='neutral'));
});
test('will not fill a missing institutional day with zero or trust another release',()=>{
  const code=Object.keys(stock.stocks)[0];
  const changed=structuredClone(stock);changed.stocks[code].s[19][5]=null;
  assert.throws(()=>assembleChipPeriods(sector,changed),/估算法人日淨額缺漏/);
  assert.throws(()=>assembleChipPeriods(sector,{...stock,releaseId:'0'.repeat(20)}),/版本不同/);
});
test('tampered bytes, traversal, and a changed estimated amount fail closed',async()=>{
  await assert.rejects(loadChipPeriods(sector,{...manifest,files:{stocks:{...manifest.files.stocks,path:'../other.json'}}},{},{validate:x=>x}),/清單尚未核驗/);
  const bytes=await fs.readFile('data/chips/'+manifest.files.stocks.path);bytes[15]^=1;
  await assert.rejects(loadChipPeriods(sector,manifest,{},{validate:x=>x,fetcher:async()=>new Response(bytes)}),/指紋不一致/);
  const changed=structuredClone(stock),code=Object.keys(changed.stocks)[0];
  changed.stocks[code].s[19][5]+=10;
  assert.throws(()=>assembleChipPeriods(sector,changed),/交叉核對/);
});
test('published movement compares the same stock cohort using yesterday’s own 20-day mean',()=>{
  const cohort=sector.sectors[0],first=7.25;
  const movement={schema:'V935_CHIPS_PREVIOUS_DAY_V1',previousDate:sector.dates.at(-2),earliestDate:'2026-11-05',
    sectors:Object.fromEntries(sector.sectors.map(s=>[s.name,{cohort:s.stockCount,matched:s.name===cohort.name?s.stockCount:0,firstNetYi:s.name===cohort.name?first:null}]))};
  // Use an earlier valid ISO date even when the moving official fixture advances.
  if(movement.earliestDate>=sector.dates[0])movement.earliestDate='2000-01-01';
  const data=assembleChipPeriods({...sector,movement},stock);
  const old=data.buckets.find(s=>s.name===cohort.name).flows;
  for(const n of [1,3,5,10,20]){
    const r=periodPoints(data,n,math);
    const point=r.points.find(x=>x.name===cohort.name);
    const expected=[first,...old.slice(0,-1)],net=expected.slice(-n).reduce((a,b)=>a+b,0);
    assert.equal(point.previous.date,sector.dates.at(-2));
    assert.equal(point.previous.net,net);
    assert.equal(point.previous.accel,net/n-expected.reduce((a,b)=>a+b,0)/20);
    assert.ok(r.points.filter(x=>x.name!==cohort.name).every(x=>x.previous===null));
  }
  movement.sectors[cohort.name].matched--;
  assert.equal(assembleChipPeriods({...sector,movement},stock).movement,null);
});
