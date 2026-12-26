import test from 'node:test';
import assert from 'node:assert/strict';
import {buildBeginnerRiskHints,supportDefense,trueGap,highOpenFade,verifiedEducationBars} from '../../stock-education-v961.mjs';
const days=Array.from({length:26},(_,i)=>new Date(Date.UTC(2026,10,i+1)).toISOString().slice(0,10));
const bar=(date,patch={})=>({date,open:103,close:104,high:105,low:100,volume:2e6,...patch});
const bars=()=>days.map(d=>bar(d));
const report=(rows=bars())=>({stock:'9001',market:'TWSE',securityType:'COMMON',tickRuleVerified:true,completed:true,isComplete:true,volumeUnit:'shares',
 closeDate:rows.at(-1).date,close:rows.at(-1).close,dailySeriesMeta:{onlyCompletedBars:true,lastDate:rows.at(-1).date},
 canonicalBars:structuredClone(rows),dailySeries:structuredClone(rows),
 priceAdjustment:{verified:true,basis:'UNADJUSTED_OFFICIAL_OHLC',corporateActionsVerified:true},
 tradingCalendar:{verified:true,source:'test-calendar',dates:days.slice()},
 officialArchiveEvidence:{schema:'OFFICIAL_RESEARCH_ARCHIVE_V1',stock:'9001',market:'TWSE',date:rows.at(-1).date,
 sourceDays:rows.map(z=>({date:z.date,source:'fixture',sourceSha256:'a'.repeat(64),volumeScopeVerified:true,volumeScope:'TWSE_REGULAR_ODD_AFTER_HOURS_WITH_BLOCK'}))}});
test('pending evidence never publishes actual zone or risk classification; examples are hypothetical',()=>{
 const r=report();r.priceAdjustment.corporateActionsVerified=false;
 const v=buildBeginnerRiskHints(r);assert.equal(v.state,'DATA_INSUFFICIENT');assert.equal(v.gap,undefined);assert.equal(v.support,undefined);
 assert.match(v.lines[0],/除權息.*不列確認價/);assert.match(v.lines[2],/假設昨天最高50元/);
 r.priceAdjustment.corporateActionsVerified=true;r.corporateActions=[{date:days[24]}];
 assert.equal(buildBeginnerRiskHints(r).state,'DATA_INSUFFICIENT');
});
test('official date, identity, gap in calendar, malformed or duplicate evidence and mismatched histories fail closed',()=>{
 for(const edit of [
  r=>r.closeDate='2026-11-25',r=>r.officialArchiveEvidence.stock='9002',r=>r.tradingCalendar.dates.splice(12,1),
  r=>r.canonicalBars[23].volume=0,r=>r.dailySeries[23].close=1,r=>r.officialArchiveEvidence.sourceDays[0].sourceSha256='not-a-hash',
  r=>r.officialArchiveEvidence.sourceDays.push(r.officialArchiveEvidence.sourceDays[0]),r=>r.completed=false]){
  const x=report();edit(x);assert.equal(buildBeginnerRiskHints(x).state,'DATA_INSUFFICIENT');
 }
});
test('reclaim alone waits; next close must confirm and observation fails on subsequent break',()=>{
 let b=bars();b[25]=bar(days[25],{open:102,close:104,high:105,low:98});
 const p=supportDefense(b);assert.equal(p.state,'WAIT_RETEST');assert.equal(p.zoneLow,100);assert.ok(Math.abs(p.zoneHigh-101.5)<1e-9);
 b=bars();b[24]=bar(days[24],{open:102,close:104,high:105,low:98});b[25]=bar(days[25],{open:103,close:105,high:106,low:101});
 assert.equal(supportDefense(b).state,'RETEST_HELD');
 b[25].low=99;assert.equal(supportDefense(b).state,'INVALIDATED');
 b[25].low=102;assert.equal(supportDefense(b).state,'NOT_CONFIRMED');
 b[24].volume=500000;assert.equal(supportDefense(b).state,'NO_PATTERN');
});
test('support is unavailable if comparable volume scope is incomplete',()=>{
 const r=report();r.officialArchiveEvidence.sourceDays[25].volumeScopeVerified=false;
 const v=buildBeginnerRiskHints(r);assert.equal(v.support.state,'DATA_INSUFFICIENT');assert.match(v.lines[0],/成交量統計口徑待核對/);
});
test('true two-day gap uses strict high/low, frozen boundaries, touch, partial, full, close breach',()=>{
 const b=bars();
 b[23]=bar(days[23],{open:107,close:108,high:109,low:106});
 b[24]=bar(days[24],{open:108,close:108,high:110,low:106});
 b[25]=bar(days[25],{open:108,close:107,high:109,low:106});
 const g=trueGap(b);assert.equal(g.direction,'UP');assert.equal(g.state,'TOUCH');assert.equal(g.zoneLow,105);assert.equal(g.zoneHigh,106);
 b[25].low=105.5;assert.equal(trueGap(b).state,'PARTIAL_FILL');
 b[25].low=105;assert.equal(trueGap(b).state,'FULL_FILL');
 b[25].low=104;b[25].close=104;assert.equal(trueGap(b).state,'INVALIDATED');
 // Equality is no formation, regardless of opening above previous close.
 const eq=bars();eq[25]={...bar(days[25]),low:105,open:106,close:107,high:108};assert.equal(trueGap(eq).state,'NO_PATTERN');
});
test('down gap uses opposing boundaries and close breach rule',()=>{
 const b=bars();
 b[24]=bar(days[24],{open:97,close:98,high:99,low:96});
 b[25]=bar(days[25],{open:98,close:98,high:99.5,low:96});
 assert.equal(trueGap(b).state,'PARTIAL_FILL');
 b[25].high=100;assert.equal(trueGap(b).state,'FULL_FILL');
 b[25].high=101;b[25].close=101;assert.equal(trueGap(b).state,'INVALIDATED');
});
test('high-open fade demands both overextended prior close and close back to yesterday or below',()=>{
 const b=bars();b[24]=bar(days[24],{open:116,close:118,high:120,low:115});b[25]=bar(days[25],{open:122,close:117,high:123,low:116});
 assert.equal(highOpenFade(b).state,'HIGH_OPEN_FADE');
 b[25].close=119;assert.equal(highOpenFade(b).state,'NO_PATTERN');
 const r=report();assert.equal(verifiedEducationBars(r).length,26);
 assert.equal(buildBeginnerRiskHints(r).state,'RESEARCH_ONLY');
 assert.match(buildBeginnerRiskHints(r).lines.at(-1),/不影響正式策略評分或排名/);
});
