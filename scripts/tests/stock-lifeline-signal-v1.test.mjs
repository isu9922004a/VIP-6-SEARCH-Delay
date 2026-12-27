import test from 'node:test';
import assert from 'node:assert/strict';
import LifeCore from '../../kline-life-03-core-v1.js';
import {lifeLineSignal,signalMatchesLife} from '../../stock-lifeline-signal-v1.mjs';
const hash='a'.repeat(64);
function fixture({side='BEAR',mode='cross',volume=2_000_000}={}){
 const dates=Array.from({length:63},(_,i)=>new Date(Date.UTC(2026,6,1+i)).toISOString().slice(0,10));
 let bars=dates.map(date=>({date,open:100,high:102,low:98,close:100,volume:1_500_000}));
 const tail=side==='BEAR'?[[100,105,99,101],[100,104,97,100],[98,103,95,98],[98,101,95,98]]:
  [[100,102,98,100],[101,104,99,101],[102,106,100,102],[103,105,101,103]];
 tail.forEach(([open,high,low,close],i)=>Object.assign(bars[58+i],{open,high,low,close}));
 const [open,high,low,close]=side==='BEAR'?
  mode==='touch'?[102,108,101,104]:mode==='equal'?[103,106,101,105]:[102,108,101,107]:
  mode==='equal'?[100,102,96,98]:[101,102,96,97];
 Object.assign(bars[62],{open,high,low,close,volume});
 const date=dates.at(-1),code='1234',market='TWSE';
 const raw={stock:code,market,closeDate:date,close,securityType:'COMMON_STOCK',tickRuleVerified:true,
  completed:true,isComplete:true,volumeUnit:'shares',dailySeriesMeta:{onlyCompletedBars:true,lastDate:date},
  priceAdjustment:{verified:true,basis:'UNADJUSTED_OFFICIAL_OHLC'},tradingCalendar:{verified:true,source:'test',dates},
  officialArchiveEvidence:{schema:'OFFICIAL_RESEARCH_ARCHIVE_V1',stock:code,market,date,sourceDays:dates.map(date=>({date,source:'fixture',sourceSha256:hash}))},
  canonicalBars:bars,dailySeries:structuredClone(bars)};
 const e=LifeCore.detect(bars,{code}).find(x=>x.k0Date===dates[61]&&x.side===side);
 assert.ok(e,'fixture actual K3–K0 seed');
 const event=LifeCore.trace(e,bars);
 assert.equal(event.referenceOnly,false);
 const life={code,date,close,bars:structuredClone(bars),event,line:event.lifeLinePrice,eventId:event.eventId,
  lifecycleState:event.lifecycleState,referenceOnly:event.referenceOnly};
 const proof={code,market,date,sha256:hash}; // Browser proof does not carry .ready.
 const priorHigh=Math.max(...bars.slice(-6,-1).map(x=>x.high));
 const release={date,dates:dates.slice(-26),records:{[code]:{market,sha256:hash,state:'ALIGNED',sameVolume:true,
  entryGuard:{close,high,priorHigh,breakout:close>priorHigh,watch:false,reasons:[]}}},sources:{[market]:[{rows:[]}]}};
 return {raw,life,proof,release};
}
test('first confirmed breakout uses only actual K3 and original checked receipt',()=>{
 const f=fixture(),initial=lifeLineSignal(f);
 assert.equal(initial.state,'WAIT');assert.equal(initial.requiresLight,true);
 const signal=lifeLineSignal({...f,light:{state:'GREEN'}});
 assert.equal(signal.state,'LONG');assert.equal(signal.marker,true);
 assert.equal(signal.date,f.raw.closeDate);assert.equal(signal.price,105);
 assert.match(signal.reason,/隔日仍要確認/);
 assert.equal(signalMatchesLife(signal,f.life),true);
 f.release.records['1234'].entryGuard.watch=true;
 f.release.records['1234'].entryGuard.reasons=['短線過熱'];
 assert.equal(lifeLineSignal({...f,light:{state:'GREEN'}}).state,'WAIT');
});
test('intraday touch or equal close cannot be promoted even with green receipt',()=>{
 for(const mode of ['touch','equal']){
  const f=fixture({mode}),signal=lifeLineSignal({...f,light:{state:'GREEN'}});
  assert.equal(signal.state,'WAIT');assert.match(signal.reason,/收盤沒站上/);
 }
});
test('support break is defensive caution only; equal support does not break',()=>{
 let f=fixture({side:'BULL'}),signal=lifeLineSignal(f);
 assert.equal(signal.state,'SHORT');assert.equal(signal.price,98);assert.match(signal.reason,/不是放空指令/);
 f=fixture({side:'BULL',mode:'equal'});
 assert.notEqual(lifeLineSignal(f).state,'SHORT');
});
test('no older marker; event, price, symbol, date, volume and price-basis mismatches fail closed',()=>{
 for(const mutate of [f=>f.life.event.k3Date=f.raw.tradingCalendar.dates[1],
  f=>f.life.date='2026-07-01',f=>f.life.bars.at(-1).close++,
  f=>f.proof.market='TPEX',f=>f.release.records['1234'].state='EX_RIGHTS',
  f=>f.release.records['1234'].sameVolume=false,f=>f.proof.ready=false,
  f=>f.raw.corporateActions=[{date:f.raw.closeDate}]]){
   const f=fixture();mutate(f);assert.equal(lifeLineSignal({...f,light:{state:'GREEN'}}).marker,false);
 }
 const f=fixture();f.life.event.lastTransition.transitionDate=f.raw.canonicalBars.at(-2).date;
 assert.notEqual(lifeLineSignal({...f,light:{state:'GREEN'}}).state,'LONG');
 assert.equal(lifeLineSignal({...fixture({volume:500_000}),light:{state:'GREEN'}}).marker,false);
 assert.equal(lifeLineSignal({...fixture({volume:1_500_000}),light:{state:'GREEN'}}).state,'WAIT');
});
