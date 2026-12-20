import test from 'node:test';
import assert from 'node:assert/strict';
import {computeSentiment,verifySentiment,modelVersion,sentimentCoverageUnavailable} from '../../chips-sentiment-v935.mjs';
import {buildSentiment} from '../v935-chips-sentiment.mjs';

const dates=Array.from({length:20},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0')),tradeDate=dates.at(-1);
const make=(code,n,delta)=>({code,rows:dates.map(()=>[n,0,0,n]),turnovers:dates.map(()=>200e8),closes:[...Array(19).fill(100),100+delta]});
const ledgers=[{stocks:[make('1234',10,2),make('2345',0,0),make('3456',-8,-1),make('4567',-2,-2)]}];
const build=(extra={})=>buildSentiment({tradeDate,dates,cohort:4,universe:5,ledgers,...extra});
test('market sentiment is recomputed under fixed documented weights, not a probability',()=>{
 const d=build();
 assert.equal(d.raw.buy,1);assert.equal(d.raw.sell,2);assert.equal(d.raw.unchanged,1);
 assert.equal(d.raw.sessions.at(-1).netTwd,0);assert.equal(d.raw.sessions.at(-1).turnoverTwd,800e8);
 assert.equal(d.raw.diversification,0);
 assert.deepEqual(d.components.map(x=>x.weight),[25,25,20,20,10]);
 assert.equal(d.score,39);assert.equal(d.label,'偏空保守');
 assert.equal(d.historyValidated,false);
});
test('a missing denominator or insufficient coverage suppresses the score',()=>{
 assert.equal(build({universe:6}),null);
 const without=ledgers.map(l=>({stocks:l.stocks.map(({turnovers,...s})=>s)}));
 assert.equal(build({ledgers:without}),null);
 const partial=structuredClone(ledgers);delete partial[0].stocks[0].turnovers;
 assert.throws(()=>build({ledgers:partial}));
 const d=build();d.raw.sessions[4].turnoverTwd=0;
 assert.equal(computeSentiment(d.raw),null);
});
test('a different trading day, changed score or wrong scope blocks display',()=>{
 const d=build(),parent={tradeDate,dates,cohort:4,sentiment:d},manifest={tradeDate,universe:5},health={latest:tradeDate};
 assert.equal(d.schema,modelVersion);assert.equal(verifySentiment(parent,manifest,health),d);
 assert.equal(verifySentiment(parent,manifest,{latest:'2026-11-21'}),null);
 assert.equal(verifySentiment(parent,{...manifest,universe:10},health),null);
 d.raw.sessions[3].date='2026-11-15';assert.equal(verifySentiment(parent,manifest,health),null);
});
test('concentration penalty is measured rather than invented from names or single prices',()=>{
 const shared=[{stocks:[make('1234',10,1),make('2345',10,1),make('3456',10,1),make('4567',10,1)]}];
 assert.equal(build({ledgers:shared}).raw.diversification,1);
 assert.equal(build({ledgers:shared}).components[4].score,10);
});

test('verified 1566/1970 coverage suppresses sentiment without suppressing institution data',()=>{
 const parent={tradeDate,dates,cohort:1566};
 const manifest={tradeDate,historyDates:dates,complete20DayCohort:1566,universe:1970};
 const health={latest:tradeDate};
 assert.deepEqual(sentimentCoverageUnavailable(parent,manifest,health),{cohort:1566,universe:1970});
 assert.equal(sentimentCoverageUnavailable({...parent,sentiment:build()},manifest,health),null);
 assert.equal(sentimentCoverageUnavailable({...parent,cohort:1576},{...manifest,complete20DayCohort:1576},health),null);
 assert.equal(sentimentCoverageUnavailable({...parent,cohort:1567},manifest,health),null);
 assert.equal(sentimentCoverageUnavailable({...parent,dates:[...dates.slice(1),tradeDate]},manifest,health),null);
 assert.equal(sentimentCoverageUnavailable(parent,manifest,{latest:'2026-11-21'}),null);
 // The at-threshold branch still renders a real recomputable score.
 const full={tradeDate,dates,cohort:4,sentiment:build()};
 const atLeast={tradeDate,historyDates:dates,complete20DayCohort:4,universe:5};
 assert.ok(verifySentiment(full,atLeast,health));
 assert.equal(sentimentCoverageUnavailable(full,atLeast,health),null);
});
