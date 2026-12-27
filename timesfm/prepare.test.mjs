import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {comparableBars,validateCalendar} from './prepare.mjs';
import {verifyPublication} from './verify-publication.mjs';
const days=Array.from({length:65},(_,i)=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10));
const bars=days.map((date,i)=>({date,open:100+i,close:100+i,high:101+i,low:99+i,volume:10000}));
const source={close:164,canonicalBars:bars};
test('only 60+ contiguous same-calendar positive valid OHLC and exact last close',()=>{
 assert.equal(comparableBars(source,days).length,65);
 assert.equal(comparableBars(source,days.slice(-60)).length,60);
 assert.equal(comparableBars(source,days.slice(-59)),null);
 assert.equal(comparableBars({...source,close:163},days),null);
 assert.equal(comparableBars({...source,canonicalBars:bars.filter((_,i)=>i!==30)},days),null);
 assert.equal(comparableBars({...source,canonicalBars:bars.map((b,i)=>i===30?{...b,high:b.close-1}:b)},days),null);
});
test('official cross-year calendar is exact and fails closed for missing proof',()=>{
 const c=JSON.parse(readFileSync('data/kronos/calendar.json'));
 const snapshot=JSON.parse(readFileSync('data/market/latest.json'));
 const d=snapshot.tradeDateIso,h=snapshot.contentSha256;
 assert.equal(validateCalendar(c,h,d).length,20);
 assert.throws(()=>validateCalendar({...c,historicalSnapshotHash:'0'.repeat(64)},h,d));
 assert.throws(()=>validateCalendar({...c,dates:c.dates.filter(x=>x<=d)},h,d));
 if(validateCalendar(c,h,d).some(x=>x.slice(0,4)!==c.coverageYear))assert.throws(()=>validateCalendar({...c,nextYearEvidence:null},h,d));
});
test('actual release verifies receipt hashes, paired evidence, quantiles and complete dated ledger', {skip:!process.env.TIMESFM_RELEASE_TEST},()=>{
 const r=verifyPublication(process.env.TIMESFM_RELEASE_TEST,'.',false);
 assert.ok(r.ready>0);
 assert.ok(r.paired<=r.ready);
});
