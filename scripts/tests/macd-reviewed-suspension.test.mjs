import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reviewedSuspension} from '../collect-enhanced-macd-v923.mjs';
const {notices}=JSON.parse(await readFile(new URL('../../config/verified-stock-trading-suspensions.json',import.meta.url)));
test('reviewed exchange suspension only applies to the matching market, stock and dates and cannot override a published quote',()=>{
 const x={market:'TWSE',code:'2431',date:'2026-12-03'};
 assert.equal(reviewedSuspension(notices,x)?.notice,'臺證上一字第1150023254號');
 for(const patch of [{date:'2026-12-02'},{date:'2026-12-14'},{market:'TPEX'},{code:'2432'},{officialQuote:{}},{archivedBar:{close:7.91}}])
  assert.equal(reviewedSuspension(notices,{...x,...patch}),null);
 assert.equal(reviewedSuspension([...notices,...notices],x),null);
});
