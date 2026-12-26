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

import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {readConclusion,stockConclusion,verifiedPriceRelease} from '../../price-window.mjs';
test('only the matching verified window reports a failed breakout followed by a recovery',async()=>{
 const read=p=>readFile(p,'utf8');
 const rawBytes=await read('data/research/2026-12-24/2385.json'),raw=JSON.parse(rawBytes);
 const proof={code:raw.stock,market:raw.market,date:raw.closeDate,sha256:createHash('sha256').update(rawBytes).digest('hex')};
 const p=await verifiedPriceRelease(read,{date:raw.closeDate});
 if(!p||p.records[raw.stock].sha256!==proof.sha256){
   assert.equal((await readConclusion(raw,proof,read)).state,'DATA_INSUFFICIENT');
   return;
 }
 const v=stockConclusion(raw,proof,p);
 assert.match(v.lines.join(' '),/96\.40.*失守.*站回.*97\.90.*97\.00.*收盤沒站上.*缺口｜沒有/);
 assert.ok(v.canSimulate);
 for(const bad of [{...proof,sha256:'a'.repeat(64)},{...proof,code:'2330'},{...proof,date:'2026-12-23'}]){
   assert.equal(stockConclusion(raw,bad,p).state,'DATA_INSUFFICIENT');
 }
 const changed=JSON.parse(await read('data/price-check/latest.json'));
 changed.records[raw.stock].sameVolume=false;
 assert.equal((await readConclusion(raw,proof,()=>JSON.stringify(changed))).state,'DATA_INSUFFICIENT');
 const rv=stockConclusion(raw,proof,changed);
 assert.equal(rv.support.state,'DATA_INSUFFICIENT');assert.equal(rv.gap.state,'NO_PATTERN');
 changed.records[raw.stock].state='EX_RIGHTS';
 assert.equal(stockConclusion(raw,proof,changed).state,'DATA_INSUFFICIENT');
});
