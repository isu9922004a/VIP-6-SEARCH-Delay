import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSectorCap,buildSectorCap} from '../v935-sector-cap.mjs';
import {capRegistry,capWithoutLargest} from '../../chips-sector-cap-v935.mjs';
const date='2026-12-04';
const stock=(code,market,close,net)=>({code,market,closes:[close],rows:Array.from({length:5},()=>[0,0,0,net/5])});
const tw={出表日期:'1151204',公司代號:'2330',公司簡稱:'台積電',已發行普通股數或TDR原股發行股數:'25932364970'};
const otc={Date:'1151204',SecuritiesCompanyCode:'3581',CompanyName:'博磊',Capitals:'51006000',ClosePrice:'82.70',MarketValue:'4218'};
test('two dated open sources, report-rounded market cap, TDR rejected and stale rows never paired',()=>{
 assert.deepEqual(parseSectorCap([tw], 'TWSE',date).get('2330'),{shares:25932364970});
 assert.equal(parseSectorCap([tw,{...tw,公司代號:'9103',公司簡稱:'樣本-DR'}], 'TWSE',date).has('9103'),false);
 assert.equal(parseSectorCap([otc], 'TPEX',date).get('3581').close,82.7);
 assert.throws(()=>parseSectorCap([tw],'TWSE','2026-12-03'),/並非同日/);
 assert.throws(()=>parseSectorCap([{...otc,MarketValue:'1'}],'TPEX',date),/核驗/);
});
test('requires whole industry and recomputes from remaining stocks; value is not biggest buy',async()=>{
 const stocks=[stock('2330','TWSE',2260,-4),stock('3581','TPEX',82.7,7)];
 const build=ss=>buildSectorCap({date,ledgers:[{sector:'半導體',stocks:ss}],fetcher:async u=>Response.json(u===capRegistry.TWSE.url?[tw]:[otc])});
 const verify=(payload,companies=stocks.map(s=>({code:s.code,net5:s.rows.reduce((n,r)=>n+r[3],0)})))=>
  capWithoutLargest({date,cohort:companies.length,buckets:[{name:'半導體',companies,members:companies.length}]},{tradeDate:date,sectorCap:payload},'半導體');
 const d=await build(stocks);
 assert.equal(d.rows[0].largest.code,'2330');
 assert.equal(verify(d).status,'verified');
 assert.equal(verify(d).withoutNet5,7);
 const missing=await build([...stocks,stock('2331','TWSE',1,0)]);
 assert.equal(missing.rows[0].largest,null);
 assert.equal(verify(missing,[{code:'2330'},{code:'3581'},{code:'2331'}]).status,'insufficient');
 d.rows[0].withoutNet5=8;assert.equal(verify(d),null);
});
