import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tradeReturns,summarizeTrades,compareStrategies,selectGroups,loadTriBacktest,TRI_PATH} from '../../tri-backtest.mjs';
import {settleSignal} from '../build-tri-backtest.mjs';
const get=p=>JSON.parse(readFileSync(p,'utf8'));
const seal=({contentSha256,...body})=>({...body,contentSha256:createHash('sha256').update(JSON.stringify(body)).digest('hex')});
const s={date:'2026-12-30',nextDate:'2026-12-31',code:'1234',name:'測試',market:'TWSE',close:100,
 low:98,ma5:99,ma20:97,prevMa20:96,priorHigh:102,volumeRatio:0.8,revenue3mYoYPct:5,operatingMarginPct:9,total5Lots:100};
const q={code:s.code,name:s.name,market:s.market,quoteDate:'20261231',open:101,close:101.3,high:104,low:99,volume:25000,change:1.3};

test('only past facts select groups, all three factors are necessary',()=>{
 assert.deepEqual(selectGroups(s),['a','b']);
 assert.deepEqual(selectGroups({...s,priorHigh:99,volumeRatio:1.2}),['a','c']);
 assert.deepEqual(selectGroups({...s,volumeRatio:1}),['a']);
 for(const k of ['operatingMarginPct','revenue3mYoYPct','total5Lots','ma5','ma20','prevMa20','volumeRatio']){
  for(const v of [0,-1,null,NaN])assert.deepEqual(selectGroups({...s,[k]:v}),[]);
 }
 assert.deepEqual(selectGroups({...s,exit:99999,netPct:99}),selectGroups(s));
});

test('a higher close is not a positive return after actual entry and specified costs',()=>{
 const r=settleSignal(s,q,s.nextDate,false);
 assert.equal(r.state,'settled');
 assert.ok(r.redChangePct>0&&r.grossPct>0&&r.netPct<0);
 assert.ok(Math.abs(r.netPct-100*(101.3*.999*.995575/(101*1.001*1.001425)-1))<1e-6);
 const pending=settleSignal(s,q,s.date,false);
 assert.equal(pending.state,'pending');
 assert.equal(pending.exit,undefined);
 const summary=summarizeTrades([r,pending,settleSignal(s,null,s.nextDate,null)]);
 assert.equal(summary.winPct,0);assert.equal(summary.redPct,100);assert.equal(summary.n,1);
 assert.equal(summary.skipped,1);assert.equal(summary.pending,1);
 assert.equal(summarizeTrades([pending]).winPct,null);
 assert.throws(()=>tradeReturns(0,100,100));
});

test('reject discontinuous prices, a 3% gap, lost breakout, identity mismatch, ex-rights and stale bars',()=>{
 for(const quote of [{open:103},{change:2},{name:'另股'},{quoteDate:'20261230'},{volume:0},{high:101},{low:103}]){
  assert.equal(settleSignal(s,{...q,...quote},s.nextDate,false).state,'skipped');
 }
 for(const rights of [null,true])assert.equal(settleSignal(s,q,s.nextDate,rights).state,'skipped');
 assert.equal(settleSignal({...s,priorHigh:99.9},{...q,open:99.2},s.nextDate,false).state,'skipped');
 assert.equal(settleSignal(s,{...q,open:102.9},s.nextDate,false).state,'settled');
});

test('later winners do not change the earlier selection and sparse data never crowns a winner',()=>{
 const rows=Array.from({length:10},(_,i)=>({date:'2026-12-1'+(6+i%3),state:'settled',netPct:1}));
 const split='2026-12-28';
 const later=rows.map(r=>({...r,date:'2026-12-29'}));
 assert.equal(compareStrategies({a:rows.slice(0,9),b:later,c:[]},split).leaderId,null);
 assert.equal(compareStrategies({a:[...rows,...later.map(r=>({...r,netPct:-20}))],b:later,c:[]},split).leaderId,'a');
 assert.equal(compareStrategies({a:rows.map(r=>({...r,date:'2026-12-18'})),b:[],c:[]},split).leaderId,null);
});

test('archived evidence has no future prices, immutable outcomes reprice from next official open and close',()=>{
 const signals=get('data/tri-backtest/signals/2026-12-18.json');
 const settled=get('data/tri-backtest/settlements/2026-12-18.json');
 const market=get('data/market/archive/'+signals.nextDate+'.json');
 assert.deepEqual(signals,seal(signals));assert.deepEqual(settled,seal(settled));
 assert.equal(signals.contentSha256,settled.signalHash);
 assert.equal(settled.exitHash,market.contentSha256);
 assert.equal(signals.references.length,26);
 assert.ok(signals.references.every(([d])=>d<=signals.date));
 assert.ok(signals.signals.length);
 for(const [i,row] of signals.signals.entries()){
  assert.equal(row.exit,undefined);assert.equal(row.netPct,undefined);assert.equal(row.open,undefined);
  assert.deepEqual(row.ids,selectGroups(row));assert.ok(row.fundAsOf<=row.date);
  const {code,result}=settled.outcomes[i];
  assert.equal(row.code,code);
  const quote=market.rows.find(r=>r.code===code);
  if(result.state==='settled')assert.deepEqual({...row,ids:undefined,...result},{...settleSignal(row,quote,market.tradeDateIso,false),ids:undefined});
 }
});

test('verified reader rejects a stale session, missing proof, future fundamentals or invented returns despite a resealed body',async()=>{
 const data=get(TRI_PATH),index=get('data/index/TAIEX.json'),market=get('data/market/latest.json');
 // Pin the clock and calendar for independence from the latest feed during updates.
 const snapshot=get('data/market/archive/'+data.date+'.json');
 const date=new Date(data.generatedAt);
 index.closeDate=data.date;
 const load=async(body,now=date)=>loadTriBacktest(async p=>JSON.stringify(p===TRI_PATH?seal(body):p.includes('TAIEX')?index:snapshot),now);
 assert.ok(market.marketCoverageReady);
 assert.ok(await load(data));
 assert.equal(await load(data,new Date('2100-12-31')),null);
 for(const change of [p=>p.sources.pop(),p=>p.strategies[0].stats.wins++,p=>p.strategies[0].rows[0].fundAsOf='2029-01-01',
  p=>p.strategies[0].rows[0].netPct=99,p=>p.strategies[0].rows[0].total5Lots=-100,p=>p.leaderId='wrong']){
  const copy=structuredClone(data);change(copy);assert.equal(await load(copy),null);
 }
});
