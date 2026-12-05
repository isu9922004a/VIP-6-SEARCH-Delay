import test from 'node:test';
import assert from 'node:assert/strict';
import {assembleBorrow,parseTpexBorrow} from '../v935-chips-borrow.mjs';
import {validateBorrow,borrowStockSummary,borrowSource,borrowCatalog} from '../../chips-borrow-v935.mjs';
const day='2026-12-04';
const fields=['股票代號','股票名稱','前日餘額','賣出','買進','現券','當日餘額','限額','前日餘額','當日賣出','當日還券','當日調整數額','當日餘額','次一營業日可借券賣出限額','備註'];
const row=(code,values)=>[code,'範例','','','','','','',...values,'',''];
const lines=[row('3581',['694,000','2,000','0','0','696,000']),row('4749',['6,547,358','0','28,000','0','6,519,358']),
 row('0001',['1','0','2','+1','0']),row('0002',['1','0','0','0','5']),row('0003',['--','0','0','0','0'])];
const raw=(data=lines)=>({date:'20261204',stat:'ok',tables:[{title:'信用額度總量管制餘額表',totalCount:data.length,date:'115/12/04',fields,data}]});
test('TPEx debt balance uses raw shares, checks signed movements and does not turn missing into zero',()=>{
 const rows=parseTpexBorrow(raw(),day);
 assert.deepEqual([...rows],[['3581',[694000,696000]],['4749',[6547358,6519358]],['0001',[1,0]]]);
 assert.throws(()=>parseTpexBorrow(raw(), '2026-12-03'),/日期/);
 assert.throws(()=>parseTpexBorrow(raw([lines[0],lines[0]]), day),/重複/);
 const swapped=raw();swapped.tables[0].fields=fields.slice().reverse();
 assert.throws(()=>parseTpexBorrow(swapped, day),/欄位/);
});
test('same-day TPEX eligible codes only, provenance required, listed/missing and stale remain explicit',async()=>{
 const cohort=['3581','4749','0001','0003'];
 const borrow=await assembleBorrow({tradeDate:day,stocks:{
   '3581':{market:'TPEX'},'4749':{market:'TPEX'},'0001':{market:'TWSE'},'0003':{market:'TPEX'}},
   inputs:cohort.map(code=>({code})),fetcher:async url=>{
    assert.equal(url,borrowSource(day));return Response.json(raw());
   }});
 assert.deepEqual(borrow.rows,[['3581',694000,696000],['4749',6547358,6519358]]);
 assert.equal(borrow.marketCohort,3);
 const d={tradeDate:day,cohort:4,borrow};
 const health={latest:day,chipsDate:day},v=validateBorrow(d,health);
 assert.ok(v);
 const present=borrowStockSummary({code:'3581',market:'TPEX'},v);
 assert.match(present.text,/696,000 股.*\+2,000 股.*不等於融券/);
 assert.equal(present.link,borrowCatalog);
 assert.match(borrowStockSummary({code:'3581',market:'TWSE'},v).text,/上市資料轉載尚未核驗/);
 assert.match(borrowStockSummary({code:'0003',market:'TPEX'},v).text,/不視為零/);
 assert.equal(validateBorrow(d,{...health,latest:'2026-12-07'}),null);
 assert.equal(validateBorrow({...d,borrow:{...borrow,source:{...borrow.source,catalog:''}}},health),null);
});
