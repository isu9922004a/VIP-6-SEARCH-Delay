import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {archiveVersionForUi} from '../../web-strategy-rank-archive-v932.mjs';
import {buildRiskSnapshot,riskDisplayRows,verifyInstitutionalFacts} from '../../market-risk-snapshot-v934.mjs';

const date='2026-12-03',fixture=new URL('../../data/market-risk-institutional/'+date+'.json',import.meta.url);
const hash='a'.repeat(64);
const days=Array.from({length:61},(_,i)=>new Date(Date.parse(date)-86400000*(60-i)).toISOString().slice(0,10));
const rows=days.map((date,i)=>({date,close:1000+2*i+20*Math.sin(i)}));
const index={symbol:'TAIEX',market:'TWSE_INDEX',completed:true,closeDate:date,close:rows.at(-1).close,
  priceAdjustment:{basis:'OFFICIAL_INDEX_LEVEL',verified:true},dailySeriesMeta:{onlyCompletedBars:true},
  sourceReceipt:{sha256:hash},dailySeries:rows,tradingCalendar:{dates:days}};
const market={tradeDateIso:date,marketCoverageReady:true,contentSha256:hash,counts:{totalRows:2,twseRows:1,tpexRows:1},
 rows:[{code:'2330',market:'TWSE',quoteDate:'20261203',change:10,volume:300,close:100,pct:10,officialTradeValue:3000,tradeValueSource:'OFFICIAL_REPORTED'},
 {code:'6488',market:'TPEX',quoteDate:'20261203',change:null,volume:300,close:100,pct:null,officialTradeValue:4000,tradeValueSource:'OFFICIAL_REPORTED'}]};
const now=new Date(date+'T22:00:00+08:00');
test('V9.34 reuses same-contract V9.33 receipts without accepting older releases',()=>{
 assert.equal(archiveVersionForUi('V9.34','V9.33'),'V9.33');
 assert.equal(archiveVersionForUi('V9.34','V9.32'),null);
});
test('same-date history calculates HV20 and distinguishes unknown change from flat',()=>{
 const a=buildRiskSnapshot({index,market,verifiedMarketHash:hash,now});
 assert.ok(a.hv20Pct>0);assert.equal(a.breadth.percent,50);assert.equal(a.breadth.flat,0);assert.equal(a.breadth.unmatched,1);
 assert.equal(a.breadth.nearLimitUp,1);assert.equal(a.breadth.limitUp,null);
 assert.equal(a.turnover.amount,7000);assert.equal(a.institutional,null);
 assert.equal(buildRiskSnapshot({index,market,now}).breadth,null);
 assert.equal(buildRiskSnapshot({index,market,verifiedMarketHash:hash,now:new Date(date+'T14:59:59+08:00')}),null);
 assert.equal(buildRiskSnapshot({index:{...index,dailySeries:rows.slice(1).filter((_,i)=>i!==3)},now}),null);
});
test('official 12/3 institutional on both markets, without mixing dates or unknown values',()=>{
 const artifact=JSON.parse(readFileSync(fixture));
 const expected={scope:'上市櫃',foreign:37947858050,trust:11283159014,dealer:9603110277,total:58834127341};
 assert.deepEqual(verifyInstitutionalFacts(artifact,date),expected);
 assert.equal(verifyInstitutionalFacts(artifact,'2026-12-02'),null);
 assert.equal(verifyInstitutionalFacts({...artifact,markets:[artifact.markets[1]]},date).scope,'上市');
 const result=buildRiskSnapshot({index,market,verifiedMarketHash:hash,institutionalFacts:artifact,now});
 assert.match(riskDisplayRows(result).find(([x])=>x==='三大法人現貨')[1],/588[.]34 億元/);
});
