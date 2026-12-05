import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyWatch,buildNextWatchlist,verifyNextWatchlist,watchGroups} from '../../chips-watchlist-v935.mjs';
const date='2026-12-04';
const base={close:102,ma20:100,gap:2,return5:3,volumeRatio:1.1,prior:1,net:2,daily:.5};
const row=(i,extra)=>({code:'23'+String(i).padStart(2,'0'),name:'測試 '+i,sector:'半導體',raw:{...base,...extra}});
const groupInputs=()=>[
 row(1,{}),row(2,{prior:0,volumeRatio:1.4}),row(3,{gap:12,close:112,return5:12,net:1,prior:3}),
 row(4,{net:-1,prior:2}),row(5,{close:97,net:-4,prior:-3,gap:-3,return5:-2}),row(6,{return5:0}),
];
test('exact same-day evidence classifies five nonoverlapping groups and never pads a list',()=>{
 const data=groupInputs(),d=buildNextWatchlist(date,data.length,data);
 assert.deepEqual(Object.keys(d.groups),Object.keys(watchGroups));
 assert.deepEqual(Object.values(d.groups).map(g=>g.map(r=>r.code)),[['2301'],['2302'],['2303'],['2304'],['2305']]);
 assert.equal(classifyWatch(data[5].raw),'none');
 assert.equal(classifyWatch({...base,prior:null}),null);
 assert.equal(buildNextWatchlist(date,5,data),null);
 assert.equal(buildNextWatchlist(date,7,[...data,data[0]]),null);
});
test('browser rejects stale candidates, duplicates, and changed input class',()=>{
 const data=groupInputs(),d=buildNextWatchlist(date,6,data);
 const parent={tradeDate:date,cohort:6,sectors:[{name:'半導體'}],watch:d},health={latest:date,chipsDate:date};
 assert.equal(verifyNextWatchlist(parent,health),d);
 assert.equal(verifyNextWatchlist(parent,{...health,latest:'2026-12-07'}),null);
 d.groups.hot[0].raw.close=110;
 assert.equal(verifyNextWatchlist(parent,health),null);
 d.groups.hot[0].raw.close=112;d.groups.warning.push(d.groups.hot[0]);
 assert.equal(verifyNextWatchlist(parent,health),null);
});
test('sort by the disclosed raw signal, without borrowing stocks from another group',()=>{
 const data=[row(1,{net:2}),row(2,{net:3}),row(3,{net:3})];
 const d=buildNextWatchlist(date,3,data);
 assert.deepEqual(d.groups.strong.map(x=>x.code),['2302','2303','2301']);
 assert.equal(d.groups.hot.length,0);
});
