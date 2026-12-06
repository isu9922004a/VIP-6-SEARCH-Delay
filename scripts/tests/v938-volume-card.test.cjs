'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const index=require('../../data/index/TAIEX.json');
const adapter=require('../../market-life-report-v96.js');
const model=()=>import('../../volume-card-v938.mjs');
const check=doc=>adapter.validate(doc,{now:new Date(doc.closeDate+'T17:00:00+08:00')});

test('V9.38 market volume card uses six receipt-matched TWSE share counts',async()=>{
 const {postcloseVolume}=await model();
 const checked=check(index);
 assert.equal(checked.ok,true,checked.reason);
 const result=postcloseVolume({index,checked});
 const bars=checked.bars.slice(-6),last=bars.at(-1).volume,prior=bars.at(-2).volume;
 assert.equal(result.date,index.closeDate);
 assert.equal(result.shares,last);
 assert.equal(result.changePct,(last/prior-1)*100);
 assert.equal(result.ratio5,last/(bars.slice(0,-1).reduce((s,b)=>s+b.volume,0)/5));
});

test('V9.38 refuses stale/unfinished data, conflicting volume or a missing historical receipt',async()=>{
 const {postcloseVolume}=await model(), checked=check(index);
 const unsafe=Object.fromEntries(Object.entries(index.sourceReceipt.confirmedShares).filter(([date])=>date!==checked.bars.at(-3).date));
 assert.equal(postcloseVolume({index:{...index,sourceReceipt:{...index.sourceReceipt,confirmedShares:unsafe}},checked}),null);
 assert.equal(postcloseVolume({index,checked:{...checked,timing:{expectedDate:'1900-01-02'}}}),null);
 assert.equal(postcloseVolume({index:{...index,completed:false},checked}),null);
 assert.equal(postcloseVolume({index,checked,life:{sourceVolumeAudit:{uncertain:true}}}),null);
 const different=checked.bars.slice();
 different[different.length-2]={...different.at(-2),volume:different.at(-2).volume+1};
 assert.equal(postcloseVolume({index,checked:{...checked,bars:different}}),null);
});

test('V9.38 deferred card displays shares, volume change, multiple and clears stale values',async()=>{
 const {paintVolumeCard}=await model();
 const classes=new Set();
 const elements={
  uxKpiVolumeCard:{dataset:{}},
  uxKpiVolumeShares:{removeAttribute(key){delete this[key];}},
  uxKpiVolumeDelta:{classList:{remove(...names){for(const name of names)classes.delete(name);},toggle(name,on){if(on)classes.add(name);else classes.delete(name);}}},
  uxKpiVolumeRatio:{},
 };
 const listeners=new Map();
 let mounted=false;
 const document={getElementById:id=>mounted?elements[id]:null,addEventListener:(name,fn)=>listeners.set(name,fn)};
 paintVolumeCard(document,{date:'2026-12-04',shares:10774189769,changePct:6.4836,ratio5:.9612});
 mounted=true;
 listeners.get('shitou:volume-card-ready-v938')();
 assert.equal(elements.uxKpiVolumeShares.textContent,'107.74 億股');
 assert.equal(elements.uxKpiVolumeDelta.textContent,'較前日 +6.48%');
 assert.equal(elements.uxKpiVolumeRatio.textContent,'前 5 日量比 0.96 倍');
 assert.equal(elements.uxKpiVolumeShares.title,'2026-12-04 集中市場成交 10,774,189,769 股');
 assert.equal(elements.uxKpiVolumeCard.dataset.tradeDate,'2026-12-04');
 assert.deepEqual([...classes],['ux-up']);
 paintVolumeCard(document,null);
 assert.equal(elements.uxKpiVolumeShares.textContent,'尚未核驗');
 assert.equal(elements.uxKpiVolumeDelta.textContent,'較前日 —');
 assert.equal(elements.uxKpiVolumeRatio.textContent,'前 5 日量比 —');
 assert.equal(elements.uxKpiVolumeCard.dataset.tradeDate,undefined);
 assert.deepEqual([...classes],[]);
});
