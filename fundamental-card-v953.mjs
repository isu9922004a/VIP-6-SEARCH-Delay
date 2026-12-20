// Display-only. Neither the lookup nor the ranking waits on this optional snapshot.
const pending='暫未核對';
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const amount=new Intl.NumberFormat('zh-TW',{maximumFractionDigits:2});
const signed=n=>(n>0?'+':'')+amount.format(n);

export function fundamentalView(snapshot,{code,date,market}){
 const row=snapshot?.rows?.[code],asOf=snapshot?.asOf;
 if(snapshot?.schema!=='FUNDAMENTAL_CHECK_V953'||!validDate(asOf)||!validDate(date)||asOf>date||
    Array.isArray(snapshot.rows)||!/^\d{4,6}$/.test(code)||!['TWSE','TPEX'].includes(row?.market)||market!==row.market)return null;
 const month=row.revenueMonth,quarter=row.quarter,basis=row.quarterBasis??snapshot.quarterBasis;
 const revenue=typeof month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month)&&month<asOf.slice(0,7)&&Number.isFinite(row.revenue3mYoYPct)&&row.revenue3mYoYPct>=-100;
 const margin=typeof quarter==='string'&&/^\d{4}-Q[1-4]$/.test(quarter)&&
  quarter.slice(0,4)+'-'+String(Number(quarter.at(-1))*3).padStart(2,'0')<asOf.slice(0,7)&&
  ['YTD','SINGLE'].includes(basis)&&Number.isFinite(row.operatingMarginPct);
 if(!revenue&&!margin)return null;
 const comparable=margin&&Number.isFinite(row.operatingMarginYoyPp);
 const pct=row.revenue3mYoYPct,delta=row.operatingMarginYoyPp;
 const sales=revenue?'截至 '+month+'，近 3 月營收合計比去年同期 '+signed(pct)+'%':'近 3 月營收年增率：'+pending;
 const profit=margin?quarter.replace('-',' ')+(basis==='YTD'?' 累計':' 單季')+'營益率 '+amount.format(row.operatingMarginPct)+'%'+
  (comparable?'，比去年同期 '+signed(delta)+' 個百分點':'，與去年同期的差異'+pending):'營益率：'+pending;
 let summary='';
 if(revenue&&comparable){
  if(pct>0&&delta<0)summary='營收增加，但每賣 100 元能留下的本業利潤變少。';
  else if(pct>0&&delta>0)summary='營收增加，營益率也比去年同期高。';
  else if(pct<0&&delta<0)summary='營收和營益率都比去年同期低。';
  else if(pct<0&&delta>0)summary='營收減少，但營益率比去年同期高。';
 }
 return {sales,profit,summary,asOf};
}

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
 const target=index.dates.filter(day=>validDate(day)&&day<=date).sort().at(-1);
 if(!target)return null;
 const snapshot=await read('archive/'+target+'.json');
 return snapshot?.schema==='FUNDAMENTAL_CHECK_V953'&&snapshot.asOf===target&&
   snapshot.rows&&typeof snapshot.rows==='object'&&!Array.isArray(snapshot.rows)?snapshot:null;
}
const requests=new Map();
async function lookup(input){
 const url=new URL('./data/fundamental-check/latest.json',import.meta.url);
 if(!requests.has(input.date)){
  requests.clear();
  const task=fetch(url,{cache:'no-cache',signal:AbortSignal.timeout(8000)})
   .then(response=>response.ok?response.json():null)
   .then(snapshot=>validDate(snapshot?.asOf)&&snapshot.asOf>input.date
     ?latestArchivedFundamental(input.date,url,fetch):snapshot).catch(()=>null);
  requests.set(input.date,task);
 }
 const task=requests.get(input.date),snapshot=await task;
 if((!snapshot||snapshot.asOf>input.date)&&requests.get(input.date)===task)requests.delete(input.date);
 return fundamentalView(snapshot,input);
}

export function mountFundamental(host,read=lookup){
 let active;
 return async input=>{
  if(!input){active=null;host.hidden=true;host.replaceChildren();return;}
  if(active&&input.code===active.code&&input.date===active.date&&input.market===active.market)return;
  active=input;
  host.hidden=false;
  host.textContent='本業確認卡｜核對中…';
  let view;
  try{view=await read(input);}catch{}
  if(active!==input)return;
  const el=(tag,text)=>{const n=host.ownerDocument.createElement(tag);n.textContent=text;return n;};
  host.replaceChildren(el('strong','本業確認卡'));
  if(!view){host.append(el('span','截至 '+input.date+'，本業資料'+pending+'。不影響評分和排名。'));return;}
  if(view.summary)host.append(el('b',view.summary));
  host.append(el('span',view.sales),el('span',view.profit),
   el('small','公開資訊觀測站、證交所與櫃買中心｜資料核對日 '+view.asOf+'｜不影響評分和排名'));
 };
}

export async function rankingNote(input){
 const view=await lookup(input);
 return view?'本業：'+view.sales+'｜'+view.profit+'（核對日 '+view.asOf+'）':'本業：'+pending;
}
