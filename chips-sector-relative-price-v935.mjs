import {CHIPS_PERIODS} from './chips-periodic-v935.mjs';
export const priceRelativeSchema='V935_SECTOR_PRICE_VS_TAIEX_V1';
const positive=x=>Number.isFinite(x)&&x>0;
const percentage=(a,b)=>100*(b/a-1);
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
export function computePriceRelative({dates,sectors,index,events}){
 if(!Array.isArray(dates)||![20,21].includes(dates.length)||!dates.every((d,i)=>validDate(d)&&(!i||dates[i-1]<d))||
   !Array.isArray(sectors)||!sectors.length||!(index instanceof Map)||!(events instanceof Map))return null;
 const date=dates.at(-1),benchmark=Object.fromEntries(CHIPS_PERIODS.map(n=>{
  const from=dates.at(-1-n),a=index.get(from),b=index.get(date);
  return [n,{from:from??null,taiexPct:positive(a)&&positive(b)?percentage(a,b):null}];
 }));
 const names=new Set(),codes=new Set(),rows=[];
 for(const {sector:name,stocks} of sectors){
  if(typeof name!=='string'||!name||names.has(name)||!Array.isArray(stocks)||!stocks.length)return null;
  names.add(name);
  if(stocks.some(s=>!/^\d{4}$/.test(s.code)||!['TWSE','TPEX'].includes(s.market)||!Array.isArray(s.closes)||s.closes.length!==dates.length||codes.has(s.code)||!codes.add(s.code)))return null;
  const periods={};
  for(const n of CHIPS_PERIODS){
   const b=benchmark[n],samples=[];let excluded=0,missing=0;
   for(const s of stocks){
    const a=s.closes.at(-1-n),z=s.closes.at(-1);
    if(!positive(a)||!positive(z)||b.taiexPct===null||!events.has(s.market)){missing++;continue;}
    if((events.get(s.market).get(s.code)??[]).some(day=>day>b.from&&day<=date)){excluded++;continue;}
    samples.push(percentage(a,z));
   }
   // Incomplete samples remain visible, but do not publish a point estimate if fewer than 80% survive.
   const sectorPct=samples.length/stocks.length>=0.8?samples.reduce((a,b)=>a+b,0)/samples.length:null;
   periods[n]={...b,samples:samples.length,excluded,missing,sectorPct,
     relativePct:sectorPct===null?null:sectorPct-b.taiexPct};
  }
  rows.push({name,members:stocks.length,periods});
 }
 return {schema:priceRelativeSchema,date,cohort:codes.size,rows};
}
export function validatePriceRelative(data,parent){
 const s=parent?.sectorPriceRelative;
 if(s?.schema!==priceRelativeSchema||s.date!==data.date||s.date!==parent.tradeDate||s.cohort!==data.cohort||
   !Array.isArray(s.rows)||s.rows.length!==data.buckets.length)return null;
 const m=new Map(s.rows.map(r=>[r.name,r]));
 const natural=x=>Number.isSafeInteger(x)&&x>=0;
 const sameStart=(from,s,n)=>n<20?from===data.buckets[0].dates.at(-1-n):from===s.earliestDate;
 if(m.size!==s.rows.length||!data.buckets.every(({name,members})=>{
  const r=m.get(name);
  return r?.members===members&&CHIPS_PERIODS.every(n=>{
    const x=r.periods?.[n];
    if(!x||![x.samples,x.excluded,x.missing].every(natural)||x.samples+x.excluded+x.missing!==members||
      (x.taiexPct!==null&&!Number.isFinite(x.taiexPct))||!sameStart(x.from,s,n))return false;
    if(x.samples/members<0.8)return x.sectorPct===null&&x.relativePct===null;
    return Number.isFinite(x.sectorPct)&&Number.isFinite(x.taiexPct)&&
      Number.isFinite(x.relativePct)&&Math.abs(x.relativePct-(x.sectorPct-x.taiexPct))<1e-8;
  });
 }))return null;
 return m;
}
