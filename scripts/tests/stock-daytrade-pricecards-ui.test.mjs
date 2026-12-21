import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const {makeLiquidityFixture}=createRequire(import.meta.url)('../fixtures/liquidity-v957-ui.cjs');
import {daytradeCardsForStock,readStockDaytradeCards} from '../../stock-daytrade-pricecards-ui.mjs';

const date='2026-12-18';
const file=p=>fs.readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const parse=p=>JSON.parse(file(p));
const officialMarket=parse('data/market/archive/2026-12-18.json');
const quote=officialMarket.rows.find(row=>row.code==='6887');
const report=(q,d=date)=>({stock:q.code,name:q.name,market:q.market,close:q.close,closeDate:d});
const longRow={code:quote.code,name:quote.name,date,entry:26,stop:25.5,noChase:26};
const long={date,candidates:[longRow],auditRows:[{...longRow,status:'CANDIDATE'}]};
test('formal candidate plan displays the exact archived pair and opening no-chase gate',()=>{
 const [buy,sell]=daytradeCardsForStock(report(quote),officialMarket,{long});
 assert.match(buy.priceLine,/觸發價（買進）：26 元｜止損價（賣出）：25\.50 元/);
 assert.match(buy.detail,/高於 26 元.*不追價/);
 assert.equal(buy.status,'待盤中確認');assert.equal(sell.entry,null);
});
test('a stale date, name, market or close cannot inherit a different price plan',()=>{
 for(const raw of [report(quote,'2026-12-17'),{...report(quote),name:'別的股票'},
  {...report(quote),market:'TPEX'},{...report(quote),close:27}]){
  const [buy]=daytradeCardsForStock(raw,officialMarket,{long});
  assert.equal(buy.status,'同日資料尚未核驗');assert.equal(buy.entry,null);
 }
});
// Original official TWSE/TPEx market archive from d774d9ce09b3e80a09c77cbd9539710ff10f59dc,
// data/market/archive/2026-12-18.json, Git blob 1197584f77332df54a8ed7f863074acda4462be8.
// Both fixed rank receipts are bound to this archive, not later corrections.
const rankedMarket=parse('scripts/fixtures/official-market-20261218-daytrade-original.json');
const longSha='0423ca250ad6ac26b1ddefc8c45549cdd0cc0c0e2187c9d3fb4734d54982f464';
const shortSha='78b84640599407313617341c9ca763b5a0194f9f73d9465a7d7186a0d93c858f';
function withArchivedRanks(market=rankedMarket) {
 const history=JSON.stringify({verified:true,date,snapshotContentSha256:rankedMarket.contentSha256,universe:rankedMarket.rows.length});
 const m={
  'data/strategy-liquidity/latest.json':JSON.stringify(makeLiquidityFixture(rankedMarket,history)),
  'data/research/manifest.json':history,
  'data/market/latest.json':JSON.stringify(market),
  'data/nextday-daytrade/latest.json':JSON.stringify({date,rules:'nextday-daytrade-v1',
   marketSha256:rankedMarket.contentSha256,contentSha256:longSha,path:'data/nextday-daytrade/archive/'+date+'-'+longSha+'.json'}),
  'data/nextday-short/latest.json':JSON.stringify({date,rule:'nextday-short-v940-1',
   marketSha256:rankedMarket.contentSha256,contentSha256:shortSha,path:'data/nextday-short/archive/'+date+'-'+shortSha+'.json'}),
 };
 return {fetch:async url=>{
  const key='data/'+url.pathname.split('/data/').at(-1);
  return {ok:true,text:async()=>m[key]??file(key)};
 }};
}
test('formal archived session: short candidate 3037 has no exec plan; 6887 was audited not listed',async()=>{
 const app=withArchivedRanks();
 const short=rankedMarket.rows.find(row=>row.code==='3037');
 const [buy,sell]=await readStockDaytradeCards(app,report(short));
 assert.equal(buy.status,'未列入正式候選');
 assert.match(sell.status,/已列入候選.*待盤中確認/);
 assert.match(sell.detail,/未提供可用的放空與回補價/);
 assert.equal(sell.entry,null);assert.equal(sell.stop,null);
 const [noLong,noShort]=await readStockDaytradeCards(app,report(rankedMarket.rows.find(row=>row.code==='6887')));
 assert.equal(noLong.status,'未列入正式候選');assert.equal(noShort.status,'未列入正式候選');
});
test('corrected official market snapshot at the same date cannot inherit either old daytrade rank',async()=>{
 assert.equal(officialMarket.tradeDateIso,rankedMarket.tradeDateIso);
 assert.notEqual(officialMarket.contentSha256,rankedMarket.contentSha256);
 const app=withArchivedRanks(officialMarket);
 const [buy,sell]=await readStockDaytradeCards(app,report(officialMarket.rows.find(row=>row.code==='3037')));
 for(const card of [buy,sell]){
  assert.equal(card.status,'同日資料尚未核驗');assert.equal(card.entry,null);assert.equal(card.stop,null);
 }
});
