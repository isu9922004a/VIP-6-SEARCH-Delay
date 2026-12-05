import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import Fixture from '../research-fixtures.cjs';
import {verifyChipsBreakoutPair as verify} from '../v935-chips-breakout-evidence.mjs';

const code='9001',market='TWSE',history=Fixture.bars(65),calendarDates=history.map(b=>b.date);
const tradeDate=calendarDates.at(-1),priorDate=calendarDates.at(-2);
function pack(bars){
 const date=bars.at(-1).date, snapshotSha='2'.repeat(64);
 const raw=Buffer.from(JSON.stringify(Fixture.report(bars,{
   priceAdjustment:{verified:true,basis:'UNADJUSTED_OFFICIAL_OHLC',corporateActionsVerified:false},
   officialArchiveEvidence:{schema:'OFFICIAL_RESEARCH_ARCHIVE_V1',stock:code,market,date}
 })));
 return {raw,snapshotSha,manifest:{
  date,schema:'OFFICIAL_RESEARCH_MANIFEST_V1',verified:true,snapshotContentSha256:snapshotSha,
  researchSessions:calendarDates.filter(a=>a<=date),stocks:{[code]:{
   ready:true,code,market,bars:bars.length,path:date+'/'+code+'.json',
   sha256:createHash('sha256').update(raw).digest('hex')
  }}
 }};
}
const today=pack(history),prior=pack(history.slice(0,-1));
const input={code,market,tradeDate,priorDate,calendarDates,today,prior};
test('pairs independently sealed adjacent daily reports; absence of a prior line stays null',()=>{
 const result=verify(input);
 assert.ok(result);
 assert.equal(result.priorReport.closeDate,priorDate);
 assert.equal(result.todayReport.closeDate,tradeDate);
 assert.notEqual(result.todaySha,result.priorSha);
 assert.equal(result.priorLife,null);
});
test('today and newer dates cannot stand in for the prior report',()=>{
 assert.equal(verify({...input,prior:today}),null);
 assert.equal(verify({...input,calendarDates:calendarDates.filter(d=>d!==priorDate)}),null);
 assert.equal(verify({...input,today:{...today,snapshotSha:'3'.repeat(64)}}),null);
});
test('rejects content changes, market mismatch and contradictory archived OHLCV',()=>{
 assert.equal(verify({...input,prior:{...prior,raw:Buffer.concat([prior.raw,Buffer.from(' ')])}}),null);
 assert.equal(verify({...input,market:'TPEX'}),null);
 const revised=history.map((b,i)=>i===history.length-2?{...b,volume:b.volume+100}:b);
 assert.equal(verify({...input,today:pack(revised)}),null);
});
