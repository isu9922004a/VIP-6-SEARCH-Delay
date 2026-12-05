'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../../lifeline-structure-v936.js');
const source=require('../../lifeline-structure-source-v936.js');
const days=(j)=>'2026-11-'+String(j+1).padStart(2,'0');
const rows=(quotes)=>quotes.map(([high,low,close],j)=>({date:days(j),open:close,high,low,close,volume:200+j}));
const swing=rows([[9,4,7],[10,5,8],[12,6,10],[11,5,9],[10,4,8],[11,6,9],[13,8,12.5],
[14,11,13],[13.5,12,12.2],[14,12,13.5],[13,9,11]]);
const replay=(bars=swing,last=bars.at(-1),more={})=>core.analyze({bars,asOf:last.date,completed:true,...more});

test('a head appears only after the required two completed right-hand sessions; future tails do not leak',()=>{
 assert.ok(!replay(swing,swing[3]).rawPivots.some(x=>x.index===2));
 const q=replay(swing,swing[4]);
 assert.deepEqual(q.rawPivots[0],{kind:'head',price:12,occurredAt:days(2),confirmedAt:days(4),index:2,confirmedIndex:4});
 assert.equal(q.resistance.price,12);
 assert.deepEqual(q,replay(swing.slice(0,5)));
 const r=replay(swing,swing[6]);
 assert.equal(r.currentEvents[0].kind,'breakWatch');
 assert.equal(r.potentialSupport.confirmedRetest,false);
 assert.equal(replay(swing,swing[7]).currentEvents[0].kind,'breakConfirmed');
 assert.equal(replay(swing,swing[8]).currentEvents[0].kind,'retestWatch');
 assert.equal(replay(swing,swing[9]).currentEvents[0].kind,'retestHeld');
 assert.equal(replay(swing,swing[9]).potentialSupport.confirmedRetest,true);
 assert.equal(replay(swing,swing[10]).currentEvents.some(x=>x.kind==='falseBreak'),false);
});
test('failure within three sessions reverts to resistance with no hindsight, support crossing is separate',()=>{
 const failed=swing.slice(0,8);
 failed.push({...swing[8],high:13,low:10,open:11,close:11});
 const d=replay(failed,failed.at(-1),{lifeLine:12});
 assert.equal(d.currentEvents[0].kind,'falseBreak');
 assert.equal(d.resistance.price,12);assert.equal(d.lifeLine,12);assert.equal(d.lifeStatus,'lost');
 assert.equal(d.distancePct.lifeLine,100*(11-12)/12);
 const lower=swing.slice(0,8);lower.push({...swing[8],high:11,low:3,open:3.5,close:3.5});
 const dropped=replay(lower);assert.equal(dropped.currentEvents.some(e=>e.kind==='supportLost'&&e.price===4),true);
 assert.equal(dropped.potentialResistance.price,4);
});
test('short history, absent proof, gaps in volume and incomplete data do not invent labels',()=>{
 const days20=rows(Array.from({length:20},(_,j)=>[12+j,8+j,10+j]));
 const asOf=days20.at(-1).date;
 const proof={tradeDate:asOf,unit:'shares',verified:true,source:'fixture'};
 const tested=replay(days20,days20.at(-1),{volume:proof});
 assert.equal(tested.volumeLevel.label,'大量關鍵價');
 assert.equal(replay(days20,days20.at(-1),{volume:{...proof,unit:'TWD'}}).volumeLevel.status,'unverified');
 const gap=[...days20];gap[0]={...gap[0],volume:0};
 assert.equal(replay(gap,gap.at(-1),{volume:proof}).volumeLevel.status,'unverified');
 assert.equal(replay(swing,swing.at(-1),{volume:{...proof,tradeDate:swing.at(-1).date}}).volumeLevel.status,'insufficient');
 assert.equal(core.analyze({bars:days20,asOf,completed:false}),null);
 assert.equal(replay([...days20,{...days20.at(-1)}]),null);
});
test('existing verified TWSE stock archive and TAIEX archive are tested without replacing exchange values',()=>{
 const stock=require('../../data/research/2026-12-04/2330.json'),market=require('../../data/index/TAIEX.json');
 if(market.closeDate!=='2026-12-04')return;
 const q=source.fromVerifiedRecord(stock,{kind:'stock',lifeLine:2200}),p=source.fromVerifiedRecord(market,{kind:'market'});
 assert.equal(q.close,stock.close);assert.equal(q.volumeLevel.status,'verified');assert.equal(q.volumeLevel.price,2000);
 assert.deepEqual(q.rawPivots.every(x=>x.confirmedAt<=q.asOf&&x.occurredAt<x.confirmedAt),true);
 assert.equal(p.close,market.close);assert.equal(p.rows.length,30);
 if(!market.sourceReceipt.confirmedShares)assert.equal(p.volumeLevel.status,'unverified');
 assert.equal(source.fromVerifiedRecord({...market,completed:false},{kind:'market'}),null);
 assert.equal(source.fromVerifiedRecord({...stock,officialArchiveEvidence:undefined},{kind:'stock'}).volumeLevel.status,'unverified');
});
