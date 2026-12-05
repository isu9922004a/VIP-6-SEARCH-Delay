import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchExRights,parseExRights,queryExRightsWindow} from '../v935-chips-ex-rights.mjs';
const start='2026-11-27',end='2026-12-04',market='TWSE';
const fields=['資料日期','股票代號','股票名稱','除權息前收盤價','除權息參考價','權值+息值','權/息','漲停價格','跌停價格','開盤競價基準','減除股利參考價','詳細資料','最近一次申報資料 季別/日期','最近一次申報每股 (單位)淨值','最近一次申報每股 (單位)盈餘'];
const doc={stat:'OK',strDate:'20261127',endDate:'20261204',fields,data:[['115年12月04日','9001','測試',...Array(12).fill('')]]};
const proof=()=>fetchExRights({market,start,end,fetcher:async()=>Response.json(doc)});
test('a covered non-event is different from an unavailable trading date or a mismatched market',async()=>{
 const r=await proof(),dates=['2026-12-03','2026-12-04'];
 assert.deepEqual(queryExRightsWindow(r,{market,code:'9001',dates}),{status:'EX_RIGHTS_EVENTS',scope:'EX_RIGHTS_ONLY',dates:[end],sha256:r.sha256});
 assert.equal(queryExRightsWindow(r,{market,code:'9002',dates}).status,'NO_EX_RIGHTS_EVENTS');
 assert.equal(queryExRightsWindow(r,{market,code:'9002',dates:['2026-12-07']}),null);
 assert.equal(queryExRightsWindow(r,{market:'TPEX',code:'9002',dates}),null);
 assert.equal(queryExRightsWindow({...r,rows:[]},{market,code:'9002',dates}),null);
});
test('reject official lookalikes with an undated response, wrong table or mismatched ROC range',()=>{
 assert.throws(()=>parseExRights({...doc,strDate:'20261126'},market,start,end));
 assert.throws(()=>parseExRights({...doc,fields:fields.slice(1)},market,start,end),/規格/);
 const row=[...doc.data[0]];row[0]='115年12月07日';
 assert.throws(()=>parseExRights({...doc,data:[row]},market,start,end),/範圍/);
 assert.throws(()=>parseExRights({...doc,data:[...doc.data,...doc.data]},market,start,end),/重複/);
});
