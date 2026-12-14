import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptsTurnoverRevision} from './turnover-revision.mjs';
const date='2026-12-14',now=new Date(date+'T22:00:00+08:00'),receipt='a'.repeat(64);
const index={close:37028.17,sourceReceipt:{sha256:receipt}};
const previous={schema:'TELEGRAM_TWSE_MARKET_FACTS_V1',date,scope:'TWSE_STOCKS',close:index.close,indexReceiptSha256:receipt,fmtqikSha256:'b'.repeat(64),miIndexSha256:'c'.repeat(64),turnover:631460084604,breadth:{up:354,down:656,flat:70},publishedAt:date+'T17:14:00+08:00'};
const payload={...previous,turnover:639077314929,publishedAt:now.toISOString()};
const confirm={value:payload.turnover,sha256:'d'.repeat(64)};
test('an agreed final turnover can advance a matching same-session official archive',()=>{
 const input={previous,payload,index,date,now,confirm};
 assert.equal(acceptsTurnoverRevision(input),true);
 for(const invalid of [
  {...input,confirm:{...confirm,value:previous.turnover}},
  {...input,confirm:{...confirm,sha256:'unknown'}},
  {...input,payload:{...payload,breadth:{up:355,down:655,flat:70}}},
  {...input,payload:{...payload,close:37000}},
  {...input,payload:{...payload,date:'2026-12-11'}},
  {...input,payload:{...payload,turnover:1},confirm:{...confirm,value:1}},
  {...input,previous:{...previous,indexReceiptSha256:'e'.repeat(64)}},
 ])assert.equal(acceptsTurnoverRevision(invalid),false);
});
