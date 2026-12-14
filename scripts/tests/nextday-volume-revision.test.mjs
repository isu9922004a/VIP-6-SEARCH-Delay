import test from 'node:test';
import assert from 'node:assert/strict';
import {pendingNextDayVolumeRevision,confirmNextDayVolumeRevision} from '../../nextday-daytrade-archive-v1.mjs';
const date='2026-12-14',market='TWSE',code='2330';
const q={code,market,quoteDate:date,open:2045,high:2080,low:2030,close:2050,volume:29130867,tradeValue:59000900000,
 volumeUnit:'shares',tradeValueSource:'OFFICIAL_REPORTED',officialTradeValue:59000900000};
const last={date,open:2045,high:2080,low:2030,close:2050,volume:28001867};
const history={code,date,verified:true,bars:[{date:'2026-12-11',volume:25000000},last]};
const source={date,market,count:1400,url:'https://www.twse.com.tw/exchangeReport/MI_INDEX?response=json&date=20261214&type=ALLBUT0999',sha256:'d'.repeat(64)};
const fact={...q,date,verified:true};
const fresh={source,records:{[code]:fact}};
const input={history,q,date,marketSha256:'a'.repeat(64),archivedReportSha256:'b'.repeat(64),fresh};
test('official snapshot volume can be reconciled with a fresh receipt without mutating the archived bar',()=>{
 assert.equal(pendingNextDayVolumeRevision(history,q,date),true);
 const got=confirmNextDayVolumeRevision(input);
 assert.equal(got.history.bars.at(-1).volume,q.volume);
 assert.deepEqual(got.history.bars[0],history.bars[0]);
 assert.equal(history.bars.at(-1).volume,28001867);
 assert.equal(got.evidence.publishedMarketSha256,input.marketSha256);
 assert.equal(got.evidence.recheckedTurnoverSha256,source.sha256);
});
test('the independently sourced official fallback still uses its receipt',()=>{
 const got=confirmNextDayVolumeRevision({...input,q:{...q,turnoverSource:{...source,sha256:'c'.repeat(64)}}});
 assert.equal(got.evidence.publishedTurnoverSha256,'c'.repeat(64));
 assert.equal(got.evidence.publishedMarketSha256,undefined);
});
test('no revision with altered date, code, market, value, price, units or missing receipt',()=>{
 for(const bad of [
  {...input,fresh:null},
  {...input,fresh:{...fresh,source:{...source,date:'2026-12-11'}}},
  {...input,fresh:{...fresh,source:{...source,sha256:'unverified'}}},
  ...[{date:'2026-12-11'},{market:'TPEX'},{code:'2331'},{tradeValue:q.tradeValue+1},{volume:q.volume-1},{close:2045},{verified:false}].map(d=>({...input,fresh:{...fresh,records:{[code]:{...fact,...d}}}})),
  {...input,q:{...q,volumeUnit:'lots'}},
  {...input,q:{...q,tradeValueSource:'ESTIMATED'}},
  {...input,q:{...q,close:2045}},
  {...input,archivedReportSha256:null}
 ])assert.equal(confirmNextDayVolumeRevision(bad),null);
});
