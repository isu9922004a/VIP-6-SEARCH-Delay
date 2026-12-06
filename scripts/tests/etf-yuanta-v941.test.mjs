import assert from 'node:assert/strict';
import test from 'node:test';
import {fetchYuantaHoldings,parseYuantaHoldings} from '../etf-holdings-yuanta-v941.mjs';
const args={code:'0050',date:'2026-12-04',nextDate:'2026-12-07'};
const fund=()=>({PCF:{markcd:'0050',fundid:'1066',trandate:'20261204',anndate:'20261207'},
 FundWeights:{Summary:{code:'1066',stkvalues:750,fundsize:1000},StockWeights:Array.from({length:15},(_,i)=>({code:String(i+2000),name:'測試股',qty:i+1,weights:5}))},
 InKind:{FundComposition:[{code:'2000',qty:1000}]}});
test('Yuanta requests next-session file but uses the actual prior valuation date and FundWeights absolute shares',async()=>{
 const report=await fetchYuantaHoldings({...args,fetchImpl:async url=>{
   assert.equal(url.hostname,'etfapi.yuantaetfs.com');assert.equal(url.searchParams.get('date'),'20261207');
   return {ok:true,json:async()=>fund()};
 }});
 assert.equal(report.date,args.date);assert.equal(report.rows[0].shares,1);assert.equal(report.rows.length,15);
});
test('Yuanta refuses mismatched dates or incomplete/ambiguous shares rather than falling back to PCF basket',()=>{
 for(const change of [
  v=>{v.PCF.trandate='20261207';},
  v=>{v.FundWeights.StockWeights[0].qty=null;},
  v=>{v.FundWeights.StockWeights[0].weights=0;},
  v=>{delete v.FundWeights;},
 ]){const v=fund();change(v);assert.throws(()=>parseYuantaHoldings(v,args));}
});
