'use strict';
// Synthetic holiday records are test fixtures only; formal data stays unchanged.
const test=require('node:test'),assert=require('node:assert/strict');
const {calendar}=require('../update-kronos-sources.cjs');
// Freeze the actual pre-rollover annual and completed-session sources verified
// before the 2027 tail was appended. Do not re-read today's mutable deployment.
const {annual:saved,completed}=require('../fixtures/kronos-pre-rollover-2026.json');
const rolled=Array.from({length:12},(_,i)=>({Date:'11601'+String(i+1).padStart(2,'0'),Name:'年度測試資料'}));
const sourceDay='2026-11-13',closures=[{date:'20261023'}];
test('official 2027 calendar with real 2026 source only reuses independently verified 2026 dates',()=>{
 const c=calendar(rolled,sourceDay,closures,saved);
 assert.equal(c.coverageYear,'2026');
 assert.equal(c.annualSourceStatus,'VERIFIED_SAME_YEAR_CACHE');
 assert.equal(c.officialEndpointCoverageYear,'2027');
 assert.equal(c.sourceSha256,saved.sourceSha256);
 assert.deepEqual(c.dates.filter(x=>x<=sourceDay),completed.dates.filter(x=>x<=sourceDay));
 assert.equal(c.dates.find(x=>x>sourceDay),'2026-11-16');
 assert.ok(!c.dates.includes('2026-10-23'));
});
test('annual-source rollover never invents current-year dates without verified historical evidence',()=>{
 for(const previous of [null,{...saved,verified:false},{...saved,coverageYear:'2027'},{...saved,sourceSha256:'fake'},
  {...saved,dates:saved.dates.slice(0,10)},{...saved,generatedAt:'2027-01-01T00:00:00Z'}])
  assert.throws(()=>calendar(rolled,sourceDay,closures,previous),/Verified current-year calendar unavailable/);
});
test('annual-source rollover rejects conflicting session chronology and known market closure',()=>{
 assert.throws(()=>calendar(rolled,sourceDay,closures,{...saved,dates:[...saved.dates].reverse()}),/chronological validation/);
 assert.throws(()=>calendar(rolled,sourceDay,[{date:'20261116'}],saved),/conflicts with verified closures/);
 assert.throws(()=>calendar(rolled,sourceDay,closures,{...saved,dates:saved.dates.filter(d=>d<=sourceDay)}),/no verified next session/);
});
test('only the immediate next-year official schedule is eligible for cached-year fallback',()=>{
 const twoYearsAhead=rolled.map(x=>({...x,Date:'117'+x.Date.slice(3)}));
 assert.throws(()=>calendar(twoYearsAhead,sourceDay,closures,saved),/Calendar year does not match source date/);
 const mixed=[...rolled.slice(0,11),{Date:'1151211'}];
 assert.throws(()=>calendar(mixed,sourceDay,closures,saved),/Calendar year does not match source date/);
});
test('official schedule for matching source year remains the primary source',()=>{
 const c=calendar(rolled,'2027-11-13',[],null);
 assert.equal(c.coverageYear,'2027');
 assert.notEqual(c.annualSourceStatus,'VERIFIED_SAME_YEAR_CACHE');
 assert.equal(c.source,'https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule');
 assert.ok(c.dates.some(d=>d>'2027-11-13'));
});
const fs=require('node:fs');
const actual2027=require('../fixtures/kronos-twse-2027-rollover.json').rows;
const tpex=require('../../config/kronos-tpex-rollover-2027.json');
const prior2026={...saved,dates:saved.dates.filter(d=>d.startsWith('2026'))};
test('Dec 4 replay preserves pre-rollover history and gets 20 sessions ending Jan 5',()=>{
 const c=calendar(actual2027,'2026-12-04',closures,prior2026,tpex);
 assert.equal(c.sourceSha256,prior2026.sourceSha256);
 assert.deepEqual(c.dates.filter(d=>d<'2027-01-01'),prior2026.dates);
 assert.equal(c.nextYearEvidence.tpex.source,tpex.source);
 assert.equal(c.nextYearEvidence.tpex.sourceSha256,tpex.sourceSha256);
 assert.match(c.nextYearEvidence.twse.sourceSha256,/^[a-f0-9]{64}$/);
 const future=c.dates.filter(d=>d>'2026-12-04').slice(0,20);
 assert.equal(future.length,20);
 assert.deepEqual(future.slice(-2),['2027-01-04','2027-01-05']);
 assert.equal(c.dates.includes('2027-01-01'),false);
 assert.equal(c.dates.at(-1),'2027-01-29');
 assert.deepEqual(calendar(actual2027,'2026-12-04',closures,c,tpex).dates,c.dates);
 assert.ok(!calendar(actual2027,'2026-12-04',[...closures,{date:'20270105'}],c,tpex).dates.includes('2027-01-05'));
});
test('a cached January tail is rejected when its independent evidence is missing or not supplied',()=>{
 const active=calendar(actual2027,'2026-12-04',closures,prior2026,tpex);
 const {nextYearEvidence,...withoutEvidence}=active;
 assert.throws(()=>calendar(actual2027,'2026-12-04',closures,withoutEvidence,tpex),/unverified next-year tail/);
 assert.throws(()=>calendar(actual2027,'2026-12-04',closures,active),/unverified next-year tail/);
 assert.deepEqual(calendar(actual2027,'2026-12-04',closures,active,tpex).dates,active.dates);
});
test('do not pad December horizon if January source is missing or contradicts the other market',()=>{
 assert.equal(calendar(actual2027,'2026-12-04',closures,prior2026).dates.filter(d=>d>'2026-12-04').length,18);
 assert.throws(()=>calendar(actual2027,'2026-12-04',closures,prior2026,{...tpex,source:'https://example.org/'}),/independently verified/);
 assert.throws(()=>calendar(actual2027,'2026-12-04',closures,prior2026,{...tpex,announcedOn:'2026-12-05'}),/independently verified/);
 const newClosure=[...actual2027,{Date:'1160105',Name:'休市'}];
 assert.throws(()=>calendar(newClosure,'2026-12-04',closures,prior2026,tpex),/stock sessions disagree/);
 const missingReopen=actual2027.filter(row=>row.Date!=='1160104');
 assert.throws(()=>calendar(missingReopen,'2026-12-04',closures,prior2026,tpex),/reopen or holiday/);
});
test('batch model TAIEX and stocks read the same frozen future calendar, without changing one-day model',()=>{
 const py=fs.readFileSync(require.resolve('../../kronos/future.py'),'utf8');
 assert.match(py,/calendar=json.loads\(\(ROOT\/'data\/kronos\/calendar.json'\)/);
 assert.match(py,/source=json.loads\(file.read_text\(\)\);cal=calendar/);
 assert.doesNotMatch(py,/cal=source\['tradingCalendar'\] if code=='TAIEX'/);
});
