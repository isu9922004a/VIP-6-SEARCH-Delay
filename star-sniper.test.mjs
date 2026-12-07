import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fields,parseTable,filterStocks,turnover,officialShares} from './star-sniper-model.mjs';
const parse=(...rows)=>parseTable([fields.join('\t'),...rows.map(x=>x.join('\t'))].join('\n'));
const row=(code,...rest)=>[code,'示意',...rest];
const good=[3,-12,100,70,150,50,1000,7];
test('嚴格淘汰、避險邊界、不得拿缺值當零',()=>{
 const r=filterStocks(parse(row('1001',...good),row('1002',0,-1,1,2,3,0,1000,4),row('1003',3,0,1,2,3,0,1000,4),row('1004',3,-1,0,-2,3,0,1000,4),row('1005',3,-1,1,2,3,51,1000,4),row('1006',3,-1,1,2,3,'',1000,4)),5);
 assert.deepEqual(r.top.map(x=>x.code),['1001']);
 assert.equal(r.eliminated.length,4);assert.equal(r.incomplete.length,1);
 assert.throws(()=>filterStocks([],NaN),/上限/);
});
test('投信外資共識優先，僅輸出前三；拒絕重複代號',()=>{
 const r=filterStocks(parse(...[1,2,3,4].map(i=>row('100'+i,i,-i,1,2,i===4?-1:1,0,1000,i===4?10:4))),5);
 assert.equal(r.top.length,3);assert.equal(r.top[0].code,'1003');
 assert.throws(()=>parse(row('1001',...good),row('1001',...good)),/重複/);
});
test('換手率股張換算，缺失、無效格式與邊界',()=>{
 assert.deepEqual(turnover('3,250','100,000,000','lots'),{v:3250000,s:100000000,pct:3.25,level:'高度活躍'});
 assert.equal(turnover('', '200'),null);assert.equal(turnover('1','0'),null);assert.equal(turnover('1,2','100'),null);
 assert.equal(turnover('8','100').level,'極端火熱');
 assert.equal(turnover('0','100').level,'市場沉靜');
});
test('發行股數只面向同日同個股，拒絕來自前一日、重複與錯誤收盤',()=>{
 const q={market:'TWSE',code:'2330'},row={出表日期:'1151207',公司代號:'2330',已發行普通股數或TDR原股發行股數:'25932364970'};
 assert.equal(officialShares([row],q,'20261207'),25932364970);
 assert.equal(officialShares([row,row],q,'20261207'),null);
 assert.equal(officialShares([row],q,'20261208'),null);
 assert.equal(officialShares([{Date:'1151207',SecuritiesCompanyCode:'8299',ClosePrice:'1750',Capitals:'80000000',MarketValue:'140000'}],{code:'8299',market:'TPEX',close:1750},'20261207'),80000000);
});

test('缺任何一項都剔除，即使另外的法人淨買超，或已不符其他篩選條件',()=>{
 const r=filterStocks(parse(row('1001',3,-1,'',3,10,0,100,7),
   row('1002',-2,-2,3,3,'',0,100,7),row('1003',3,-1,1,2,3,0,0,1)),5);
 assert.equal(r.total,0);assert.equal(r.eliminated.length,0);
 assert.deepEqual(r.incomplete.map(s=>s.missing),[['主力'],['外資'],['自營避險或成交量']]);
});
