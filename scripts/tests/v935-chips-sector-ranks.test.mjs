import {test} from 'node:test';
import assert from 'node:assert/strict';
import {computeSectorSignals,sectorRanking} from '../../chips-sector-ranks-v935.mjs';
const dates=Array.from({length:20},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
const date=dates.at(-1);
const rows=flows=>flows.map(x=>[x,0,0,x]);
const stock=(code,net,current)=>({code,rows:rows(net),closes:[...Array(19).fill(100),current]});
const flowA=[...Array(10).fill(0),...Array(5).fill(-2),...Array(5).fill(3)];
const flowB=Array(20).fill(1);
const flowC=Array(20).fill(-3);
const ledgers=[{sector:'低位',stocks:[stock('2330',flowA,101)]},{sector:'穩健',stocks:[stock('2303',flowB,110)]},
 {sector:'賣超',stocks:[stock('2881',flowC,99)]}];
const data={date,dates,cohort:3,buckets:ledgers.map(({sector,stocks})=>({name:sector,members:stocks.length,flows:stocks[0].rows.map(x=>x[3])}))};
const parent={tradeDate:date,sectorSignals:computeSectorSignals(ledgers)};
const rel={date,cohort:3,rows:data.buckets.map(({name,members},i)=>({name,members,periods:{5:{pct:[1,3,-1][i]}}}))};
const math={quadrant:()=>'-'};
const rank=(kind,other={})=>sectorRanking(kind,5,other.data??data,other.rel??rel,other.parent??parent,math);
const names=output=>output.map(x=>x.name);
test('signed flow, acceleration and relative denominator rank separately',()=>{
 assert.deepEqual(names(rank('inflow')),['低位','穩健']);
 assert.deepEqual(names(rank('outflow')),['賣超']);
 assert.deepEqual(names(rank('relative')),['穩健','低位']);
 assert.deepEqual(names(rank('acceleration')),['低位']);
 assert.equal(rank('inflow')[0].buy,1);assert.equal(rank('outflow')[0].sell,1);
 assert.equal(rank('inflow')[0].above,1);assert.equal(rank('inflow')[0].change,null);
});
test('low-base recovery requires a real flow reversal plus constructive price; streak uses contiguous sessions',()=>{
 const r=rank('low');
 assert.deepEqual(names(r),['低位']);assert.ok(r[0].prior5<0&&r[0].latest5>0&&r[0].return5>0);
 assert.deepEqual(rank('sustained').map(x=>x.streak),[5,5]);
 assert.equal(rank('low',{parent:{...parent,tradeDate:dates.at(-2)}}),null);
 assert.equal(rank('relative',{rel:{...rel,cohort:99}}),null);
 assert.equal(computeSectorSignals([...ledgers,{sector:'副本',stocks:[ledgers[0].stocks[0]]}]),null);
});
test('amount rank change is computed only from all-sector, same-sample prior observations',()=>{
 const moved={...data,movement:{previousDate:dates.at(-2),sectors:Object.fromEntries(data.buckets.map(b=>[b.name,{firstNetYi:0}]))}};
 assert.equal(rank('inflow',{data:moved})[0].change,0);
 delete moved.movement.sectors['賣超'];
 assert.equal(rank('inflow',{data:moved})[0].change,null);
});
