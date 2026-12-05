export const creditSchema='V935_CHIPS_CREDIT_V1';
const hex=/^[a-f0-9]{64}$/,dateRx=/^\d{4}-\d{2}-\d{2}$/;
const count=x=>Number.isSafeInteger(x)&&x>=0;
export function creditSource(market,date){
 if(!dateRx.test(date??''))throw Error('信用交易日期格式錯誤');
 if(market==='TWSE')return 'https://www.twse.com.tw/rwd/zh/marginTrading/MI_MARGN?date='+date.replaceAll('-','')+'&selectType=ALL&response=json';
 if(market==='TPEX')return 'https://www.tpex.org.tw/web/stock/margin_trading/margin_balance/margin_bal_result.php?l=zh-tw&o=json&d='+(Number(date.slice(0,4))-1911)+date.slice(4).replaceAll('-','/');
 throw Error('未知信用資料來源');
}
export function validateCreditAsset(parent,health){
 const x=parent?.credit;
 if(x?.schema!==creditSchema||x.tradeDate!==parent.tradeDate||x.tradeDate!==health.latest||x.tradeDate!==health.chipsDate||
    x.baseDate!==parent.dates?.at(-6)||x.cohort!==parent.cohort||!count(x.cohort)||!x.cohort||
    !Array.isArray(x.sources)||x.sources.length!==4||!Array.isArray(x.rows)||x.rows.length>x.cohort||!Array.isArray(x.alerts))return null;
 if(!['TWSE','TPEX'].every(m=>[x.tradeDate,x.baseDate].every(date=>x.sources.filter(s=>s.market===m&&s.date===date&&s.url===creditSource(m,date)&&hex.test(s.sha256)&&count(s.count)&&s.count>0).length===1)))return null;
 const rows=new Map();
 for(const r of x.rows){
   if(!Array.isArray(r)||r.length!==8||!/^\d{4}$/.test(r[0])||rows.has(r[0])||!['TWSE','TPEX'].includes(r[1])||
      ![r[2],r[3],r[5],r[6]].every(count)||!(r[4]===null&&r[7]===null)&&![r[4],r[7]].every(count))return null;
   rows.set(r[0],r);
 }
 const seen=new Set();
 for(const a of x.alerts){
   if(seen.has(a.code)||!rows.has(a.code)||!a.name||!a.sector||!marginWarning(rows.get(a.code),a))return null;
   seen.add(a.code);
 }
 return {data:x,rows};
}
export function marginWarning(row,{return5,net}={}){
 const current=row?.[3],base=row?.[4];
 return count(current)&&count(base)&&base>0&&current-base>=100&&(current-base)/base>=.10&&
  Number.isFinite(return5)&&return5<=0&&Number.isFinite(net)&&net<=0;
}
export function creditStockSummary(row){
 if(!row)return '融資融券：此檔當日未有核驗資料，不以零代替。';
 const fmt=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
 const ratio=row[3]>0?fmt.format(100*row[6]/row[3])+'%':'不適用（融資餘額為 0）';
 const diff=n=>(n>0?'+':'')+fmt.format(n);
 return '融資餘額 '+fmt.format(row[3])+' 張（日增減 '+diff(row[3]-row[2])+'）；融券餘額 '+fmt.format(row[6])+' 張（日增減 '+diff(row[6]-row[5])+'）；券資比 '+ratio+'。';
}
