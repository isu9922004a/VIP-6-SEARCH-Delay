import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reportEvidence,buildReportModel,lineReportText,officialSite,reportKinds} from '../../chips-reports-v935.mjs';
const dates=Array.from({length:20},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
const date=dates.at(-1),sector={tradeDate:date,productionReady:true};
const health={status:'updating',latest:'2026-11-21',chipsDate:date,universe:10,matched:8,commonCohort:7};
const data={date,dates,cohort:7,buckets:[{name:'半導體',members:7,flows:[null,...dates.slice(1).map((_,i)=>i-9)]}]};
test('the LINE caption carries coverage and stale-data warnings and links to the official site',()=>{
 const e=reportEvidence(health,sector);assert.match(e.coverage,/8／10.*80%/);
 const r=buildReportModel('heat',{health,sector,periods:data});
 assert.ok(r);assert.equal(r.chart.model.rows[0].cells[0],null);
 assert.match(lineReportText(r),/歷史資料，非最新交易日/);
 assert.match(lineReportText(r),/部分市場核驗/);
 assert.ok(lineReportText(r).includes(officialSite));
 assert.equal(Object.keys(reportKinds).length,5);
});
test('unverified or mixed-date data cannot generate PNG or LINE summaries',()=>{
 assert.equal(reportEvidence({...health,status:'error'},sector),null);
 assert.equal(reportEvidence({...health,matched:11},sector),null);
 assert.equal(buildReportModel('heat',{health,sector,periods:{...data,date:'2026-11-19'}}),null);
 assert.equal(buildReportModel('stock',{health,sector}),null);
 assert.equal(buildReportModel('watch',{health,sector,institution:{}}),null);
});
