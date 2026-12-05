import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTdcc,assembleHolders} from '../v935-chips-holders.mjs';
import {validateHolders,holderStockSummary,holdersSource} from '../../chips-holders-v935.mjs';
const date='2026-12-04',code='9001',header='資料日期,證券代號,持股分級,人數,股數,占集保庫存數比例%';
const lines=[header,...Array.from({length:17},(_,i)=>{
 const k=i+1;
 return ['20261204',code+'  ',k,1,({1:250,2:100,12:500001,16:1,17:500350})[k]??0,k===17?100:0].join(',');
})];
const raw=Buffer.from(lines.join('\r\n')+'\r\n');
test('uses separately reported depository inventory and excludes adjustment from holder bands',()=>{
 const result=parseTdcc(raw,date,new Set([code]));
 assert.deepEqual(result,{dataDate:date,rows:[[code,500001,250,500350]]});
 assert.match(holderStockSummary(result.rows[0]),/400,001 股起.*99.93%.*0.05%/);
});
test('rejects future and old snapshots, incomplete files, missing tiers and overlapping rows',()=>{
 assert.throws(()=>parseTdcc(raw,'2026-12-03',new Set([code])),/日期/);
 assert.throws(()=>parseTdcc(raw,'2027-02-06',new Set([code])),/日期/);
 assert.throws(()=>parseTdcc(Buffer.from(raw.slice(0,-2)),date,new Set([code])),/不完整/);
 assert.throws(()=>parseTdcc(Buffer.from(lines.slice(0,-1).join('\n')+'\n'),date,new Set([code])),/無完整/);
 assert.throws(()=>parseTdcc(Buffer.concat([raw,Buffer.from(lines[1]+'\n')]),date,new Set([code])),/重複/);
});
test('keeps source date explicit and binds only to the current verified cohort',async()=>{
 const data=await assembleHolders({tradeDate:date,inputs:[{code}],fetcher:async url=>{
  assert.equal(url,holdersSource);return new Response(raw);
 }});
 const parent={holders:data,tradeDate:date,cohort:1},health={latest:date,chipsDate:date};
 assert.ok(validateHolders(parent,health)?.rows.has(code));
 assert.equal(validateHolders(parent,{...health,latest:'2026-12-07'}),null);
 assert.equal(validateHolders({...parent,holders:{...data,rows:[[code,500350,251,500350]]}},health),null);
});
