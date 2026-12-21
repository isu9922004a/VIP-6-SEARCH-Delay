import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateStrategyLiquidity as gate} from '../../strategy-liquidity-v957.mjs';
const sessions=['2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-21'];
function fixture(){
 const date=sessions.at(-1),code='2330',market='TWSE';
 const bars=sessions.map(date=>({date,volume:1_000_000,open:100,high:102,low:98,close:101}));
 const quote={code,market,quoteDate:date.replaceAll('-',''),volumeUnit:'shares',...bars.at(-1),officialTradeValue:50_000_000,tradeValueSource:'OFFICIAL_REPORTED'};
 const report={stock:code,market,closeDate:date,marketDate:date,completed:true,isComplete:true,volumeUnit:'shares',dailySeriesMeta:{onlyCompletedBars:true},dailySeries:bars};
 return {date,code,market,quote,report,sessions,verified:true,daytrade:true};
}
test('inclusive policy boundaries and exact previous 5 days',()=>assert.equal(gate(fixture()).status,'PASS'));
test('999.999 lots is not rounded into admission',()=>{const x=fixture();x.quote.volume=999_999;assert.equal(gate(x).status,'FAIL')});
test('today high volume cannot hide prior average deficiency',()=>{const x=fixture();x.quote.volume=x.report.dailySeries.at(-1).volume=9_000_000;x.report.dailySeries[0].volume=999_999;assert.equal(gate(x).status,'FAIL')});
test('daytrade amount independent of volume',()=>{const x=fixture();x.quote.officialTradeValue=49_999_999;assert.equal(gate(x).status,'FAIL');x.daytrade=false;assert.equal(gate(x).status,'PASS')});
test('estimates never pass daytrade amount',()=>{const x=fixture();x.quote.tradeValueSource='ESTIMATED';assert.equal(gate(x).status,'DATA')});
test('wrong unit, stale dates, mismatched volume, unverified reports, missing session all fail closed',()=>{for(const change of [x=>x.quote.volumeUnit='lots',x=>x.report.marketDate='2026-12-18',x=>x.report.dailySeries.at(-1).volume++,x=>x.verified=false,x=>x.report.dailySeries.splice(2,1),x=>x.quote.quoteDate='20261218']){const x=fixture();change(x);assert.equal(gate(x).status,'DATA')}});
