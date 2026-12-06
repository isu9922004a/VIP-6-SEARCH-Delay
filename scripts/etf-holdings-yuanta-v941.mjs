// Official issuer endpoint observed calling PCF/Daily from the holdings page.
// Only FundWeights.StockWeights (actual holdings) is accepted; InKind is a basket.
const issuer='https://etfapi.yuantaetfs.com/ectranslation/api/bridge';
const funds={'0050':'1066','0056':'1084','00713':'1164','00850':null};
const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s);
const compact=s=>s.replaceAll('-','');
function source(code){return {name:'元大投信每日持股',url:'https://www.yuantaetfs.com/product/detail/'+code+'/ratio'};}
export function parseYuantaHoldings(payload,{code,date,nextDate}){
 if(!Object.hasOwn(funds,code)||!iso(date)||!iso(nextDate)||nextDate<=date)throw Error('無法核對元大基金與申報日');
 const p=payload?.PCF,weights=payload?.FundWeights,summary=weights?.Summary,stocks=weights?.StockWeights;
 if(p?.markcd!==code||p.trandate!==compact(date)||p.anndate!==compact(nextDate)||
    !/^[0-9]+$/.test(p.fundid)||summary?.code!==p.fundid||(funds[code]&&p.fundid!==funds[code]))throw Error('元大持股基金或實際日期不一致');
 if(!Array.isArray(stocks)||stocks.length<15||stocks.length>300||!Number.isFinite(summary.stkvalues)||!Number.isFinite(summary.fundsize)||summary.stkvalues<=0||summary.fundsize<=0||
    stocks.some(row=>!row||!/^\d{4,6}$/.test(row.code)||typeof row.name!=='string'||!row.name.trim()||
      !Number.isSafeInteger(row.qty)||row.qty<=0||!Number.isFinite(row.weights)||row.weights<0||row.weights>100)||
    new Set(stocks.map(row=>row.code)).size!==stocks.length)throw Error('元大持股股數欄位或完整性未核對');
 const expected=summary.stkvalues/summary.fundsize*100,actual=stocks.reduce((sum,row)=>sum+row.weights,0);
 // Issuer rounds each percentage to two places; allow the cumulative rounding
 // error while still rejecting a truncated or otherwise mismatched table.
 if(Math.abs(actual-expected)>0.05+0.0051*stocks.length)throw Error('元大持股明細與官方資產占比不符');
 return {code,date,source:source(code),basis:'actual-stock-shares',rows:stocks.map(row=>({code:row.code,name:row.name.trim(),shares:row.qty}))};
}
export async function fetchYuantaHoldings({code,date,nextDate,signal,fetchImpl=fetch}){
 if(!Object.hasOwn(funds,code)||!iso(date)||!iso(nextDate)||nextDate<=date)throw Error('未取得已核驗的下一申報交易日');
 const url=new URL(issuer);
 url.search=new URLSearchParams({APIType:'ETFAPI',CompanyName:'YUANTAFUNDS',PageName:'/product/detail/'+code+'/ratio',
   DeviceId:'null',FuncId:'PCF/Daily',AppName:'ETF',Device:'3',Platform:'ETF',ticker:code,date:compact(nextDate)}).toString();
 const res=await fetchImpl(url,{signal,headers:{Accept:'application/json'}});
 if(!res.ok)throw Error('元大投信持股來源暫時無法取得');
 const json=await res.json();
 return parseYuantaHoldings(json?.ResultCode===0?json.Data:json,{code,date,nextDate});
}
