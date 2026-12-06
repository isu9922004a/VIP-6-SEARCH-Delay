import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCtbcHoldings} from '../etf-holdings-ctbc-v941.mjs';

const date='2026-12-04', nextDate='2026-12-07';
const opts={code:'00406A',date,nextDate,quotes:new Map([['2330',{date,close:50}]])};
const make=()=>({ResultCode:0,Data:{Data:[{
  ETF_ID:'00406A',FID:'E0038',幣別:'TWD',公告日:'2026/12/07',淨值日期:'2026/12/04',
  每受益權單位淨資產價值DATE:'2026/12/04',NAV_DATE:'2026-12-04T00:00:00',
  基金淨資產價值:'1,000,000',每現金申購買回基數之受益權單位數:'500,000'
}],Detail:[{Code:'STOCK',Name:'股票',Sum:50,Data:[
  {invtp_:'STOCK',cur_:'TWD',code_:'2330',name_:'台積電',qty_:'10,000.00',price_:'50.00',amount_:'500,000.00',weights_:'50.00'}
]},{Code:'OPTION',Data:[{qty_:'999'}]}]}});

test('CTBC uses actual stock shares from the dated stock table, not basket units or derivatives',()=>{
  const result=parseCtbcHoldings(make(),opts);
  assert.equal(result.date,date);
  assert.deepEqual(result.rows,[{code:'2330',name:'台積電',shares:10000}]);
});
test('CTBC rejects wrong announcement/NAV day, stale prices, and incomplete or scaled baskets',()=>{
  for(const mutate of [
    x=>x.Data.Data[0].公告日='2026/12/04', x=>x.Data.Data[0].淨值日期='2026/12/03',
    x=>x.Data.Detail[0].Data[0].price_='51.00', x=>x.Data.Detail[0].Data[0].qty_='500.00',
    x=>x.Data.Detail[0].Sum=83, x=>x.Data.Detail[0].Data=[]
  ]){
    const x=make();mutate(x);assert.throws(()=>parseCtbcHoldings(x,opts),/中信/);
  }
  assert.throws(()=>parseCtbcHoldings(make(),{...opts,quotes:new Map([['2330',{date,close:60}]])}),/同日官方行情/);
});
