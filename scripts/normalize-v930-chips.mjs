// Strict official-share normalization. This module does not publish production data.
import assert from 'node:assert/strict';
const TWSE_FIELDS=['證券代號','證券名稱','外陸資買進股數(不含外資自營商)','外陸資賣出股數(不含外資自營商)','外陸資買賣超股數(不含外資自營商)','外資自營商買進股數','外資自營商賣出股數','外資自營商買賣超股數','投信買進股數','投信賣出股數','投信買賣超股數','自營商買賣超股數','自營商買進股數(自行買賣)','自營商賣出股數(自行買賣)','自營商買賣超股數(自行買賣)','自營商買進股數(避險)','自營商賣出股數(避險)','自營商買賣超股數(避險)','三大法人買賣超股數'];
// Official TPEx grouped header order: https://www.tpex.org.tw/web/stock/3insti/daily_trade/3itrade_hedge_result.php?l=zh-tw&o=htm&se=E
const TPEX_FIELDS=['代號','名稱',...Array.from({length:7},()=>['買進股數','賣出股數','買賣超股數']).flat(),'三大法人買賣超股數合計'];
function integer(v){const s=String(v).trim();assert.match(s,/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)$/,'missing/invalid share count');const n=Number(s.replaceAll(',',''));assert.ok(Number.isSafeInteger(n));return n;}
export function normalize(doc,market,date){
 assert.match(date,/^\d{4}-\d{2}-\d{2}$/);
 const [y,m,d]=date.split('-');
 assert.ok(market==='TWSE'||market==='TPEX');
 let t=doc;
 if(market==='TWSE'){assert.equal(doc.stat,'OK');assert.equal(doc.date,y+m+d);assert.equal(doc.selectType,'ALL');assert.deepEqual(doc.fields,TWSE_FIELDS);assert.equal(doc.total,doc.data.length);}
 else {assert.equal(doc.template,'/template/insti/dailyTrade');assert.equal(doc.stat,'ok');assert.equal(doc.date,String(Number(y)-1911)+'/'+m+'/'+d);t=doc.tables[0];assert.equal(t.date,doc.date);assert.deepEqual(t.fields,TPEX_FIELDS);assert.equal(t.totalCount,t.data.length);}
 assert.ok(t.data.length>0);
 const seen=new Set();
 return t.data.map(row=>{
  assert.equal(row.length,t.fields.length);
  const code=String(row[0]).trim(),name=String(row[1]).trim();assert.ok(code&&name&&!seen.has(code),'missing or duplicate security');seen.add(code);
  const n=[null,null,...row.slice(2).map(integer)];
  const trip=market==='TWSE'?[2,5,8,12,15]:[2,5,8,11,14,17,20];
  for(const i of trip){assert.ok(n[i]>=0&&n[i+1]>=0,code);assert.equal(n[i]-n[i+1],n[i+2],code+' buy-sell');}
  const [foreign,foreignDealer,trust,dealerSelf,dealerHedge,dealer,total]=market==='TWSE'?[n[4],n[7],n[10],n[14],n[17],n[11],n[18]]:[n[4],n[7],n[13],n[16],n[19],n[22],n[23]];
  if(market==='TPEX')assert.equal(n[4]+n[7],n[10],code+' foreign subtotal');
  assert.equal(dealerSelf+dealerHedge,dealer,code+' dealer subtotal');
  assert.equal(foreign+trust+dealer,total,code+' institutional total');
  return {market,date,code,name,foreignShares:foreign,foreignDealerShares:foreignDealer,trustShares:trust,dealerSelfShares:dealerSelf,dealerHedgeShares:dealerHedge,dealerShares:dealer,totalShares:total,ordinaryCodeCandidate:/^[1-9]\d{3}$/.test(code)};
 });
}
