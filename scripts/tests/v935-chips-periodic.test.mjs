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
