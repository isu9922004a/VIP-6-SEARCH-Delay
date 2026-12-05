import test from 'node:test';
import assert from 'node:assert/strict';
import {auditHistoricalSentiment} from '../v935-sentiment-backtest.mjs';
const dates=['2026-11-27','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04'];
const bars=dates.map((date,i)=>({date,close:100+i}));
const index={instrumentType:'TAIEX',closeDate:dates.at(-1),close:105,completed:true,dailySeries:bars,
  tradingCalendar:{verified:true,dates:[...dates,'2026-12-07']}};
test('evaluates feature rows only when original seal matches that session, and labels only after',async()=>{
 const loadFeature=async date=>date==='2026-11-30'?{date,score:70,seal:'2026-12-01T07:00:00.000Z'}:{date,score:60,seal:date+'T06:00:00.000Z'};
 const report=await auditHistoricalSentiment({index,loadFeature});
 assert.equal(report.verifiedFeatures,5);assert.equal(report.missingFeatures,1);
 assert.equal(report.rows[1].score,null);
 assert.deepEqual(report.rows[0].labels[5],{state:'VERIFIED_OFFICIAL_CLOSE',date:'2026-12-04',percent:5});
 assert.equal(report.rows.at(-1).labels[1].state,'PENDING_OUTCOME');
 assert.equal(report.sessions[1].eligible,4);
 assert.equal(report.sessions[1].minimumSampleReached,false);
 assert.ok(report.sessions[1].buckets.every(b=>b.meanIndexChangePct===null));
 assert.equal(report.performanceValidated,false);
});
test('preserves genuinely missing official outcomes and refuses later candles or unverified date lists',async()=>{
 const loadFeature=async date=>({date,score:0,seal:date+'T06:00:00.000Z'});
 const report=await auditHistoricalSentiment({index:{...index,dailySeries:bars.filter(x=>x.date!=='2026-11-30')},loadFeature});
 assert.equal(report.rows[0].score,0);
 assert.equal(report.rows[0].labels[1].state,'OFFICIAL_CLOSE_MISSING');
 assert.equal(report.rows[0].labels[1].date,'2026-11-30');
 await assert.rejects(()=>auditHistoricalSentiment({index:{...index,dailySeries:[...bars,{date:'2026-12-07',close:999}]},loadFeature}));
 await assert.rejects(()=>auditHistoricalSentiment({index:{...index,tradingCalendar:{...index.tradingCalendar,verified:false}},loadFeature}));
});
