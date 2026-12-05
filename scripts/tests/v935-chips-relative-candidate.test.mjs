import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assembleRelativeCandidate,sameResponsePair} from '../v935-chips-relative-candidate.mjs';
const dateList=Array.from({length:20},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
const data=(date,override={})=>{
  const id={date,market:'TWSE',code:'2330'};
  return {priced:{...id,close:10,totalShares:20,volumeShares:488},institution:{...id,totalShares:20},
    quote:{...id,open:10,high:10,low:10,close:10,volume:500,tradeValue:1_000,verified:true},
    archiveStatus:'volumeChanged',quoteSha:'a'.repeat(64),instiSha:'b'.repeat(64),...override};
};
test('rebuilds each flow using the same receipt as actual turnover without changing historical volume',()=>{
  const input=data(dateList[0]);
  const before=JSON.stringify(input);
  const pair=sameResponsePair(input);
  assert.equal(pair.flow.volume,500);
  assert.equal(pair.turnover.volume,500);
  assert.equal(pair.flow.priceSha256,pair.turnover.sourceSha256);
  assert.equal(pair.turnover.tradeValue,1000);
  assert.equal(JSON.stringify(input),before);
  for(const override of [
    {archiveStatus:'ohlcChanged'}, {archiveStatus:'missingSource'}, {quoteSha:'invalid'},
    {quote:{...input.quote,close:11}}, {quote:{...input.quote,market:'TPEX'}},
    {quote:{...input.quote,tradeValue:0}}, {quote:{...input.quote,volume:1.5}},
    {institution:{...input.institution,totalShares:40}}, {institution:{...input.institution,date:dateList[1]}}
  ])assert.equal(sameResponsePair({...input,...override}),null);
});
test('sector periods reuse the same stock-days and withhold the entire affected period on a missing row',()=>{
  const tradeDate=dateList.at(-1),dates=dateList;
  const stock={tradeDate,dates,completeCohortCount:1,stocks:{2330:{market:'TWSE',industry:'半導體'}}};
  const sector={tradeDate,dates,sectors:[{name:'半導體',stockCount:1,net1dYi:0.000002,net5dYi:0.000010,net20dYi:0.000040}]};
  const entries=dates.map(date=>({sector:'半導體',pair:sameResponsePair(data(date))}));
  const candidate=assembleRelativeCandidate({dates,stock,sector,entries,sources:[]});
  assert.equal(candidate.productionReady,false);
  assert.equal(candidate.sectors[0].periods[20].pct,20);
  assert.equal(candidate.sectors[0].periods[3].turnoverTwd,3000);
  assert.equal(candidate.sectors[0].days.length,20);
  const missing=assembleRelativeCandidate({dates,stock,sector,entries:entries.slice(1),sources:[]});
  assert.equal(missing.sectors[0].periods[20].pct,null);
  assert.equal(missing.sectors[0].periods[20].matched,19);
  assert.equal(missing.sectors[0].periods[10].pct,20);
  assert.equal(missing.sectors[0].days[0].pct,null);
  assert.equal(missing.coverage[20],0);
  assert.throws(()=>assembleRelativeCandidate({dates,stock,sector:{...sector,sectors:[{...sector.sectors[0],net1dYi:20}]},entries,sources:[]}));
});
