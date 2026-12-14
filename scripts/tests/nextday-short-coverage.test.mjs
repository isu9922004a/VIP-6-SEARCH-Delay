import test from 'node:test';
import assert from 'node:assert/strict';
import {improvesSameSessionShortScan} from '../../nextday-short-v940.mjs';
const scenario=(pending,date='2026-12-14')=>({date,skippedPendingCount:pending.length,rows:['2330','1303','2317'].map(code=>[code,pending.includes(code)?2:0])});
test('replacing a same-session archive requires fewer pending rows, with no new pending stocks',()=>{
 const prev=scenario(['2330','1303']);
 assert.equal(improvesSameSessionShortScan(prev,scenario(['2330'])),true);
 assert.equal(improvesSameSessionShortScan(prev,scenario([])),true);
 assert.equal(improvesSameSessionShortScan(prev,scenario(['2330','1303'])),false);
 assert.equal(improvesSameSessionShortScan(prev,scenario(['2317'])),false);
 assert.equal(improvesSameSessionShortScan(prev,scenario(['2330'],'2026-12-11')),false);
});
