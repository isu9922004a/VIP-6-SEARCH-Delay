export const holdersSchema='V935_TDCC_HOLDINGS_V1';
export const holdersSource='https://opendata.tdcc.com.tw/getOD.ashx?id=1-5';
export const holdersCatalog='https://data.gov.tw/dataset/11452';
const pos=x=>Number.isSafeInteger(x)&&x>0, nonneg=x=>Number.isSafeInteger(x)&&x>=0;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x));
export function plausibleHolderDate(date,tradeDate){
 return day(date)&&day(tradeDate)&&date<=tradeDate&&(Date.parse(tradeDate)-Date.parse(date))<=35*86400000;
}
export function validateHolders(parent,health){
 const d=parent?.holders;
 if(d?.schema!==holdersSchema||d.tradeDate!==parent.tradeDate||d.tradeDate!==health.chipsDate||d.tradeDate!==health.latest||
    !plausibleHolderDate(d.dataDate,d.tradeDate)||d.source!==holdersSource||!(/^[a-f0-9]{64}$/.test(d.sha256??''))||
    !pos(d.cohort)||d.cohort!==parent.cohort||!Array.isArray(d.rows)||!d.rows.length||d.rows.length>d.cohort)return null;
 const map=new Map();
 for(const row of d.rows){
   if(!Array.isArray(row)||row.length!==4)return null;
   const [code,large,small,total]=row;
   if(typeof code!=='string'||!/^\d{4}$/.test(code)||map.has(code)||!nonneg(large)||!nonneg(small)||!pos(total)||large+small>total)return null;
   map.set(code,row);
 }
 return {data:d,rows:map};
}
export function holderStockSummary(row){
 const [,large,small,total]=row;
 const f=new Intl.NumberFormat('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});
 return '持股超過 400 張（400,001 股起）占 '+f.format(100*large/total)+'%；小額持股（1～999 股）占 '+f.format(100*small/total)+'%。';
}
