export const holdersSchema='V935_TDCC_HOLDINGS_V1';
export const holdersSource='https://opendata.tdcc.com.tw/getOD.ashx?id=1-5';
export const holdersCatalog='https://data.gov.tw/dataset/11452';
const pos=x=>Number.isSafeInteger(x)&&x>0, nonneg=x=>Number.isSafeInteger(x)&&x>=0;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function plausibleHolderDate(date,tradeDate){
 return day(date)&&day(tradeDate)&&date<=tradeDate&&(Date.parse(tradeDate)-Date.parse(date))<=35*86400000;
}
function mapRows(rows,cohort){
 if(!Array.isArray(rows)||!rows.length||rows.length>cohort)return null;
 const map=new Map();
 for(const row of rows){
   if(!Array.isArray(row)||row.length!==4)return null;
   const [code,large,small,total]=row;
   if(typeof code!=='string'||!/^\d{4}$/.test(code)||map.has(code)||!nonneg(large)||!nonneg(small)||!pos(total)||large+small>total)return null;
   map.set(code,row);
 }
 return map;
}
export function validateHolders(parent,health){
 const d=parent?.holders;
 if(d?.schema!==holdersSchema||d.tradeDate!==parent.tradeDate||d.tradeDate!==health.chipsDate||d.tradeDate!==health.latest||
    !plausibleHolderDate(d.dataDate,d.tradeDate)||d.source!==holdersSource||!hash(d.sha256)||
    !pos(d.cohort)||d.cohort!==parent.cohort)return null;
 const rows=mapRows(d.rows,d.cohort);if(!rows)return null;
 const prev=d.previous;
 if(prev===undefined)return {data:d,rows,previous:null};
 if(!prev||!isComparableHolderDate(prev.dataDate,d.dataDate)||!plausibleHolderDate(prev.dataDate,prev.tradeDate)||
    prev.tradeDate>=d.tradeDate||!hash(prev.sourceSha256)||!hash(prev.archiveSha256)||
    !/^[a-f0-9]{20}$/.test(prev.releaseId??''))return null;
 const earlier=mapRows(prev.rows,d.cohort);
 if(!earlier||[...earlier.keys()].some(code=>!rows.has(code)))return null;
 return {data:d,rows,previous:{dataDate:prev.dataDate,rows:earlier}};
}
export function isComparableHolderDate(previous,current){
 return day(previous)&&day(current)&&previous<current&&Date.parse(current)-Date.parse(previous)<=14*86400000;
}
export function holderChanges(holdings,code){
 const row=holdings?.rows.get(code),previous=holdings?.previous?.rows.get(code);
 if(!row||!previous)return null;
 return {date:holdings.previous.dataDate,large:100*(row[1]/row[3]-previous[1]/previous[3]),small:100*(row[2]/row[3]-previous[2]/previous[3])};
}
export function holderChangeSummary(holdings,code){
 const d=holderChanges(holdings,code);
 if(!d)return '前期尚無可比封存，不推測比例變化。';
 const f=new Intl.NumberFormat('zh-TW',{signDisplay:'exceptZero',minimumFractionDigits:2,maximumFractionDigits:2});
 return '與 '+d.date+' 比較：大戶 '+f.format(d.large)+' 個百分點；小額 '+f.format(d.small)+' 個百分點。這是持股比例變化，不代表這些人一定買進或賣出。';
}
export function holderStockSummary(row){
 const [,large,small,total]=row;
 const f=new Intl.NumberFormat('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2});
 return '持股超過 400 張（400,001 股起）占 '+f.format(100*large/total)+'%；小額持股（1～999 股）占 '+f.format(100*small/total)+'%。';
}
