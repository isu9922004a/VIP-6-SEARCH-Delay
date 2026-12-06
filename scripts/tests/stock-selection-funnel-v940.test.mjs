import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {selectionFunnelModel} from '../../stock-selection-funnel-v940.mjs';
const require=createRequire(import.meta.url);
const release=require('../../data/nextday-daytrade/latest.json');
const nextday=require('../../'+release.path).scan;
const macd=require('../../data/enhanced-macd/latest.json').result;

test('valid native specimens for all six preserve actual distinct funnel counters',()=>{
 const checks=['VOLUME_PREV','TRADE_VALUE','CROSS20'].map(key=>({key,pass:true}));
 const cases=[
  [{phase1QuoteCount:1938,phase1Eligible:180,successCount:178,formalLaunchCandidates:Array(5),failed:2},[1938,180,178,5]],
  [nextday,release.date==='2026-12-04'?[1949,470,468,0]:null],
  [{universe:1949,quick:215,verified:210,candidates:Array(3),data:5},[1949,215,210,3]],
  [{counts:{total:1949,industryQualified:3,formal:1},records:[{kind:'NEWBORN',industryQualified:true,formalCandidate:true},{kind:'NO_SIGNAL',industryQualified:true},{kind:'INSUFFICIENT_DATA',industryQualified:true,reason:'資料待核對'}]},[1949,3,2,1]],
  [{marketTotal:1949,results:[{status:'PASS',checks},{status:'FAIL',checks:checks.map(c=>c.key==='CROSS20'?{...c,pass:false}:c)},{status:'FAIL',checks:checks.map(c=>c.key==='TRADE_VALUE'?{...c,pass:false}:c)}],candidates:[{}]},[1949,2,2,1]],
  [{ordinaryUniverse:Object.values(macd.pool).reduce((t,p)=>t+p.common,0),preFiltered:'3 項',deepScanned:'完整',totalQualified:macd.qualified.length,funnelStats:macd.funnelStats},macd.funnelStats?[macd.funnelStats.universe,macd.funnelStats.initial,macd.funnelStats.deep,macd.qualified.length]:[Object.values(macd.pool).reduce((t,p)=>t+p.common,0),null,null,macd.qualified.length]]
 ];
 cases.forEach(([scan,counts],i)=>{
  const actual=selectionFunnelModel(i+1,scan,'native');
  if(counts)assert.deepEqual(actual.counts,counts,'策略 '+(i+1));
  else assert.equal(actual.counts[3],scan.candidates.length);
 });
});

test('a receipt with no stage proof stays unknown; genuine zero remains zero',()=>{
 assert.deepEqual(selectionFunnelModel(1,null).counts,[null,null,null,null]);
 assert.deepEqual(selectionFunnelModel(1,{total:30,planned:24,scanned:24,formal:0}).counts,[30,null,null,0]);
 assert.deepEqual(selectionFunnelModel(1,{total:30,formal:3,coverage:{verified:15,data:5},funnelStats:{initial:20}}),{counts:[30,20,15,3],reasons:[['資料待核對',5]]});
 assert.deepEqual(selectionFunnelModel(4,{funnelStats:{universe:20,initial:7,deep:14,qualified:2}}).counts,[20,7,null,2]);
});

test('unknown long audit outcomes cannot turn pending rows into verified stages',()=>{
 assert.deepEqual(selectionFunnelModel(2,{total:1,auditRows:[{status:'INSUFFICIENT_DATA',reason:'unknown'}],candidates:[]},'native').counts,[1,null,null,0]);
});
