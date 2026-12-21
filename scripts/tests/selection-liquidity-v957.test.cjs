const test=require('node:test'),assert=require('node:assert/strict');
const p=require('../../scan-exclusions-rsi-v5328.js'),g=require('../../selection-decision-v2.js');
const days=['2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-21'];
const sample=()=>({marketDate:days.at(-1),volumeUnit:'shares',completed:true,expectedTradingDates:days,
 canonicalBars:days.map(date=>({date,volume:1000000}))});
const quote=()=>({quoteDate:days.at(-1),volumeUnit:'shares',volume:1000000});
test('explicit stock volume and preceding five official sessions required',()=>{
 const r=sample(),q=quote();assert.equal(p.liquidity(r,q).ok,true);
 r.canonicalBars[0].volume=999999;assert.equal(p.liquidity(r,q).ok,false);
 r.canonicalBars[0].volume=1000000;q.volume=999999;assert.equal(p.liquidity(r,q).known,false);
 q.volume=1000000;delete r.expectedTradingDates;assert.equal(p.liquidity(r,q).known,false);
});
test('relative spike cannot compensate for low absolute volume and risk labels retain cause',()=>{
 const r=sample(),q=quote();r.canonicalBars.at(-1).volume=q.volume=999999;
 const liq=p.liquidity(r,q);assert.equal(liq.ok,false);assert.equal(liq.known,true);
 const d=g.evaluate('MAIN',{state:'OBSERVE',monthlyStatus:'PASS',features:{},reasons:[]},{formal:true,hardReject:true,hardRejectReasons:[liq.reason]});
 assert.equal(d.formalEligible,false);assert.equal(d.state,'EXCLUDE');assert.match(d.reasons.join(''),/1,000張/);
});
