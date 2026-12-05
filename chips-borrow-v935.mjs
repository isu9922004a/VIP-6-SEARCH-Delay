export const borrowSchema='V935_TPEX_SHORT_SALE_BALANCE_V1';
export const borrowCatalog='https://data.gov.tw/dataset/11632';
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const shares=x=>Number.isSafeInteger(x)&&x>=0;
export function borrowSource(date){
 if(!iso(date))return null;
 const [y,m,d]=date.split('-');
 return 'https://www.tpex.org.tw/web/stock/margin_trading/margin_sbl/margin_sbl_result.php?d='+(Number(y)-1911)+'%2F'+m+'%2F'+d+'&l=zh-tw&o=json';
}
export function validateBorrow(parent,health){
 const d=parent?.borrow;
 if(d?.schema!==borrowSchema||d.market!=='TPEX'||d.unit!=='shares'||d.tradeDate!==parent.tradeDate||
    d.tradeDate!==health?.latest||d.tradeDate!==health?.chipsDate||!iso(d.tradeDate)||
    d.cohort!==parent.cohort||!shares(d.cohort)||!shares(d.marketCohort)||d.marketCohort>d.cohort||
    d.source?.url!==borrowSource(d.tradeDate)||d.source.catalog!==borrowCatalog||
    !/^[0-9a-f]{64}$/.test(d.source.sha256)||!shares(d.source.count)||
    !Array.isArray(d.rows)||!d.rows.length||d.rows.length>Math.min(d.marketCohort,d.source.count))return null;
 const rows=new Map();
 for(const r of d.rows){
  if(!Array.isArray(r)||r.length!==3||typeof r[0]!=='string'||!/^\d{4}$/.test(r[0])||
    rows.has(r[0])||!shares(r[1])||!shares(r[2]))return null;
  rows.set(r[0],{yesterday:r[1],today:r[2]});
 }
 return {data:d,rows};
}
const number=new Intl.NumberFormat('zh-TW');
export function borrowStockSummary(stock,checked){
 if(stock.market==='TWSE')return {text:'借券賣出餘額｜上市資料轉載尚未核驗，請查證交所；不以上櫃數字或融券餘額替代。',link:'https://www.twse.com.tw/zh/trading/margin/twt93u.html',label:'證交所官方查詢'};
 const row=stock.market==='TPEX'&&checked?.rows.get(stock.code);
 if(!row)return {text:'借券賣出餘額｜這檔上櫃股票的同日資料尚未核驗，不視為零。'};
 const delta=row.today-row.yesterday;
 return {text:'借券賣出餘額｜上櫃｜'+checked.data.tradeDate+'｜'+number.format(row.today)+' 股；較前交易日 '+(delta>0?'+':'')+number.format(delta)+' 股。這是借入後已賣出、尚未回補還券的股數，不等於融券，也不代表股價一定下跌。每日盤後更新。',
  link:borrowCatalog,label:'資料來源：櫃買中心開放資料'};
}
