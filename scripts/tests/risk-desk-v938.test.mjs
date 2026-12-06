import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {buildRiskSnapshot} from '../../market-risk-snapshot-v934.mjs';
import {buildRiskSeries,institutionalFive,riskExposure,riskSentiment} from '../../risk-desk-v938-model.mjs';

const load=path=>JSON.parse(fs.readFileSync(new URL('../../'+path,import.meta.url),'utf8'));
const index=load('data/index/TAIEX.json'),market=load('data/market/latest.json');
const now=new Date(index.closeDate+'T16:00:00+08:00');
const snapshot=buildRiskSnapshot({index,market,verifiedMarketHash:market.contentSha256,now});
test('risk desk plots exactly 32 verified sessions and shares the live HV20 formula',()=>{
 assert.ok(snapshot,'current confirmed archive is available');
 const points=buildRiskSeries(index,snapshot);
 assert.equal(points.length,32);
 assert.equal(points.at(-1).date,snapshot.date);
 assert.equal(points.at(-1).close,snapshot.close);
 assert.ok(Math.abs(points.at(-1).hv-snapshot.hv20Pct)<1e-8);
 assert.ok(points.every(v=>v.bands&&v.bands.upper>=v.bands.average&&v.bands.average>=v.bands.lower));
 const withGap=structuredClone(index);
 withGap.dailySeries.splice(-14,1);
 assert.deepEqual(buildRiskSeries(withGap,snapshot),[]);
 assert.deepEqual(buildRiskSeries(index,{...snapshot,hv20Pct:snapshot.hv20Pct+1}),[]);
});
test('direction indicator refuses insufficient verified breadth and never turns large HV into bias',()=>{
 assert.equal(riskSentiment({ma20DeviationPct:4}),null);
 const a={ma20DeviationPct:0,breadth:{up:600,down:300,flat:100,denominator:1000,unmatched:0},hv20Pct:64};
 assert.equal(riskSentiment(a).score,58);
 assert.equal(riskSentiment({...a,hv20Pct:12}).score,58);
 assert.equal(riskSentiment({...a,breadth:{up:500,down:300,flat:90,denominator:1000,unmatched:110}}),null);
 const high=riskExposure(64,riskSentiment(a)),low=riskExposure(12,riskSentiment(a));
 assert.ok(high.holding[1]<low.holding[1]);
 assert.deepEqual(high.cash,[100-high.holding[1],100-high.holding[0]]);
 assert.equal(high.tranches.reduce((a,b)=>a+b,0),100);
 assert.equal(high.checklist.length,3);
 assert.equal(riskExposure(64,null),null);
});
test('cash flow rollup requires five exact verified days with the same market scope',()=>{
 const dates=index.tradingCalendar.dates.filter(x=>x<=index.closeDate).slice(-5);
 const receipt=(date,market='TWSE')=>({date,schema:'OFFICIAL_RISK_INSTITUTIONAL_V934',markets:[{
  market,foreign:10,trust:20,dealer:30,total:60,sourceSha256:'a'.repeat(64),retrievedAt:date+'T16:00:00+08:00',
  source:market==='TWSE'?'https://www.twse.com.tw/rwd/zh/fund/BFI82U?dayDate='+date.replaceAll('-',''):'https://www.tpex.org.tw/openapi/v1/tpex_3insti_summary'
 }]});
 const data=dates.map(x=>receipt(x));
 assert.equal(institutionalFive(index,index.closeDate,data)?.total,300);
 assert.equal(institutionalFive(index,index.closeDate,data.slice(1)),null);
 assert.equal(institutionalFive(index,index.closeDate,[...data,receipt(dates[2])]),null);
 assert.equal(institutionalFive(index,index.closeDate,[...data.slice(0,-1),receipt(dates[4],'TPEX')]),null);
});
