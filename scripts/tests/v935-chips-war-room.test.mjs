import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {summarizeWarRoom} from '../../chips-war-room-v935.mjs';
import healthApi from '../../chips-health-v935.js';
const d='2026-12-04',prior='2026-12-03';
const fixture=()=>({health:{latest:d,chipsDate:d,status:'partial',commonCohort:8},sector:{
  tradeDate:d,productionReady:true,marketSummary:{latest:{date:d,foreignYi:1,trustYi:1,dealerYi:-4,totalYi:-2}},
  sectors:[{name:'甲業',net1dYi:2,net5dYi:3,accelYiPerDay:4,stockCount:4,buyCount1d:3},
    {name:'乙業',net1dYi:-4,net5dYi:-5,accelYiPerDay:-3,stockCount:4,buyCount1d:1}]}
});
test('aggregate direction is separate from the strongest single industry',()=>{
  const {health,sector}=fixture(),r=summarizeWarRoom(health,sector);
  assert.equal(r.netYi,-2);assert.deepEqual(r.buy.map(x=>x.name),['甲業']);
  assert.deepEqual(r.sell.map(x=>x.name),['乙業']);assert.equal(r.buyPct,50);
  assert.deepEqual(r.weakening.map(x=>x.name),['乙業']);
});
test('stale cohort can only be rendered with its actual archived date',()=>{
  const {health,sector}=fixture();sector.marketSummary.latest.date=health.chipsDate=sector.tradeDate=prior;health.status='updating';
  const r=summarizeWarRoom(health,sector);assert.equal(r.stale,true);assert.equal(r.date,prior);
});
test('missing data, wrong dates or mismatched totals block all market metrics',()=>{
  const {health,sector}=fixture();
  assert.equal(summarizeWarRoom({...health,status:'error'},sector),null);
  assert.equal(summarizeWarRoom({...health,chipsDate:prior},sector),null);
  assert.equal(summarizeWarRoom({...health,commonCohort:100},sector),null);
  sector.marketSummary.latest.totalYi++;
  assert.equal(summarizeWarRoom(health,sector),null);
});
test('reads the real published fixed-cohort sizes and official series without substituting zeros',async()=>{
  const read=async file=>JSON.parse(await fs.readFile(file,'utf8'));
  const [calendar,market,manifest]=await Promise.all(['data/market/research-calendar.json','data/market/latest.json','data/chips/manifest.json'].map(read));
  const sector=await read('data/chips/'+manifest.files.sector.path);
  const health=healthApi.assess({calendar,market,manifest,sector});
  const r=summarizeWarRoom(health,sector);
  assert.equal(r.cohort,manifest.complete20DayCohort);assert.equal(r.date,manifest.tradeDate);
  assert.equal(r.netYi,sector.marketSummary.latest.totalYi);assert.ok(r.buyPct>=0&&r.buyPct<=100);
});
