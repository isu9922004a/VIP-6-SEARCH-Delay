import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkWindow} from '../build-price-check.mjs';
import {exRightsSource,exRightsSchema} from '../v935-chips-ex-rights.mjs';
const dates=Array.from({length:26},(_,i)=>new Date(Date.UTC(2026,11,i+1)).toISOString().slice(0,10));
function fixture(market){
  const code='2385';
  const bars=dates.map(date=>({date,open:100,low:99,high:102,close:101,volume:1000000}));
  const quotes=new Map(bars.map(b=>[b.date,new Map([[code,{...b,code,market,quoteDate:b.date.replaceAll('-',''),change:0,pct:0,volumeUnit:'shares'}]])]));
  const receipts=[[0,12],[13,25]].map(([i,j])=>({market,start:dates[i],end:dates[j],schema:exRightsSchema,
    url:exRightsSource(market,dates[i],dates[j]),sha256:'1'.repeat(64),count:0,rows:[]}));
  return {dates,bars,quotes,market,code,receipts};
}
for(const board of ['TWSE','TPEX'])test(board+' checks every date, corporate-action coverage and trading reference',()=>{
  const f=fixture(board);
  assert.equal(checkWindow(f),'ALIGNED');
  assert.equal(checkWindow({...f,receipts:f.receipts.slice(1)}),'EX_PENDING');
  assert.equal(checkWindow({...f,receipts:[...f.receipts,f.receipts[0]]}),'EX_PENDING');
  const row=f.quotes.get(dates[9]).get(f.code);
  row.change=null;assert.equal(checkWindow(f),'REFERENCE');
  row.change=-2;assert.equal(checkWindow(f),'RESET');
  row.change=0;row.open=99;assert.equal(checkWindow(f),'QUOTE');row.open=100;
  Object.assign(f.receipts[1],{rows:[[dates[13],f.code]],count:1});
  assert.equal(checkWindow(f),'EX_RIGHTS');
  f.receipts[1].rows[0][1]='2330';
  assert.equal(checkWindow(f),'ALIGNED');
  f.quotes.delete(dates[0]);assert.equal(checkWindow(f),'QUOTE');
});
