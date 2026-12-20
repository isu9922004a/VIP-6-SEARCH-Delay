// Display-only, optional official-data supplement. Never affects signals or dispatch.
import {strategyRowIdentity} from './daily-industry.mjs';

const source='https://isu9922004a.github.io/VIP-6-SEARCH-Delay/data/fundamental-check/latest.json';
const day=v=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const marketCode=v=>v==='TWSE'||v==='TPEX';
const stockCode=v=>typeof v==='string'&&/^\d{4,6}$/.test(v);
const signed=(v,p=2)=>{
 const n=Number(v.toFixed(p));
 return (n>0?'+':'')+n.toFixed(p);
};

async function latestArchivedFundamental(date,latestUrl,fetcher){
 const signal=AbortSignal.timeout(3000);
 const read=async path=>{
  try{
   const response=await fetcher(new URL(path,latestUrl).href,{redirect:'manual',cache:'no-cache',signal});
   return response.ok?await response.json():null;
  }catch{return null;}
 };
 const index=await read('archive-index.json');
 if(index?.schema!=='FUNDAMENTAL_CHECK_ARCHIVE_V1'||!Array.isArray(index.dates))return null;
 const target=index.dates.filter(day=>isValidDate(day)&&day<=date).sort().at(-1);
 if(!target)return null;
 const snapshot=await read('archive/'+target+'.json');
 return snapshot?.schema==='FUNDAMENTAL_CHECK_V953'&&snapshot.asOf===target&&
   snapshot.rows&&typeof snapshot.rows==='object'&&!Array.isArray(snapshot.rows)?snapshot:null;
}
const isValidDate=day;
export async function loadFundamentalCheck(date,fetcher){
 if(!day(date)||typeof fetcher!=='function')return null;
 try{
  const response=await fetcher(source,{redirect:'manual',signal:AbortSignal.timeout(5000)});
  if(!response.ok)return null;
  const data=await response.json();
  if(day(data?.asOf)&&data.asOf>date){
   const fallback=await latestArchivedFundamental(date,source,fetcher);
   if(fallback)return fallback;
  }
  if(data?.schema!=='FUNDAMENTAL_CHECK_V953'||!day(data.asOf)||data.asOf>date||
     !data.rows||typeof data.rows!=='object'||Array.isArray(data.rows))return null;
  return data;
 }catch{return null;}
}

function fundamentalMetrics(snapshot,code,market){
 if(!snapshot||!stockCode(code)||!marketCode(market)||!Object.hasOwn(snapshot.rows,code))return [];
 const row=snapshot.rows[code];
 if(row?.market!==market)return [];
 const lines=[];
 const month=typeof row.revenueMonth==='string'&&row.revenueMonth.match(/^(20\d{2})-(0[1-9]|1[0-2])$/);
 const quarter=typeof row.quarter==='string'&&row.quarter.match(/^(20\d{2})-Q([1-4])$/);
 const maxPeriod=snapshot.asOf.slice(0,7);
 if(month&&row.revenueMonth<maxPeriod&&Number.isFinite(row.revenue3mYoYPct)&&row.revenue3mYoYPct>=-100)
  lines.push('近 3 月營收年增 '+signed(row.revenue3mYoYPct)+'%（截至 '+row.revenueMonth+'）');
 if(quarter&&quarter[1]+'-'+String(3*Number(quarter[2])).padStart(2,'0')<maxPeriod&&
    ['YTD','SINGLE'].includes(row.quarterBasis)&&Number.isFinite(row.operatingMarginPct)){
  const period=quarter[1]+' Q'+quarter[2]+(row.quarterBasis==='YTD'?' 累計':' 單季');
  const delta=Number.isFinite(row.operatingMarginYoyPp)?'，年變動 '+signed(row.operatingMarginYoyPp)+' 個百分點':'，年變動待核對';
  lines.push(period+'營益率 '+Number(row.operatingMarginPct.toFixed(2)).toFixed(2)+'%'+delta);
 }
 return lines;
}

export function fundamentalCheckLines(snapshot,code,market){
 const metrics=fundamentalMetrics(snapshot,code,market);
 return ['🏢 本業確認卡',...(metrics.length?metrics.map(s=>'・'+s).concat('・資料核對日：'+snapshot.asOf):['・本業資料待核對'])];
}

export function appendDailyFundamentals(rawLine,renderedLine,industries,snapshot){
 if(!snapshot||typeof renderedLine!=='string')return renderedLine;
 const q=strategyRowIdentity(rawLine,industries);
 if(!q)return renderedLine;
 const metrics=fundamentalMetrics(snapshot,q.code,q.market);
 const text=metrics.length?metrics.join('｜')+'｜核對 '+snapshot.asOf:'待核對';
 const pos=renderedLine.indexOf('\n'), row=pos<0?renderedLine:renderedLine.slice(0,pos);
 if(!row.includes('｜入選：'))return renderedLine;
 return row+'\n　🏢 本業：'+text+(pos<0?'':renderedLine.slice(pos));
}
