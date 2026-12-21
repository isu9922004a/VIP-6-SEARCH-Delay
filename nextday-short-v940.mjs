import {LIQUIDITY_V957} from './strategy-liquidity-v957.mjs';
import {buildNextDayEligibility,officialEligibilityUrls} from './nextday-daytrade-eligibility-v1.mjs';

export const SHORT_RULE='nextday-short-v940-1';
export const SHORT_SCHEMA='SHITOU_NEXTDAY_SHORT_ARCHIVE_V1';
export const SHORT_LIMITS=Object.freeze({todayShares:LIQUIDITY_V957.minTodayShares,prior5AverageShares:LIQUIDITY_V957.minPrior5AverageShares,turnoverNTD:LIQUIDITY_V957.minDaytradeTurnoverNTD,volumeRatio:1.2});
const statuses=['FAIL','EXCLUDED','PENDING','CANDIDATE'];
const pendingStatus=statuses.indexOf('PENDING');
export function improvesSameSessionShortScan(previous,next){
 if(previous?.date!==next?.date||!Array.isArray(previous?.rows)||!Array.isArray(next?.rows)||
    !Number.isInteger(previous.skippedPendingCount)||!Number.isInteger(next.skippedPendingCount)||
    next.skippedPendingCount>=previous.skippedPendingCount)return false;
 const oldPending=new Set(previous.rows.filter(row=>row[1]===pendingStatus).map(row=>row[0]));
 return next.rows.every(row=>row[1]!==pendingStatus||oldPending.has(row[0]));
}
const auditReasons=[
 '資格或交易日不符','未列官方當沖或先賣後買暫停','先賣後買資格未確認','同日官方量額未核驗','當日成交量或金額不足',
 '非普通股','未滿 21 根連續有效日 K','完成日 K 或最後一日量價不符','完成日 K 尚未核驗','官方成交金額尚未核驗',
 '日量、均量或相對量不足','當日振幅不足或接近跌停','未符合高檔爆量上影或短均／弱勢轉折','隔日盤後觀察候選',
];
// Display accessor: call only with a scan returned by the official reader.
export function verifiedShortAudit(scan,code){
 const row=scan?.rows?.find(r=>r[0]===code);
 return row?{status:statuses[row[1]],reason:auditReasons[row[2]]}:null;
}
const FLAG='暫停現股賣出後現款買進當沖註記';
const fields=['open','high','low','close','volume'];
const iso=/^\d{4}-\d{2}-\d{2}$/;
const hash=/^[a-f0-9]{64}$/;
const ordinary=code=>typeof code==='string'&&/^(?!91)[1-9]\d{3}$/.test(code);

// The buy-first listing is necessary but insufficient: read the separate
// official sell-first flag. TWSE Y and TPEx ＊ are the published indicators.
export function buildShortEligibility({date,quotes,exclusions,sources}) {
 const long=buildNextDayEligibility({date,quotes,exclusions,sources});
 const flags={};
 for(const exchange of ['TWSE','TPEX']){
  const tables=sources[exchange]?.tables?.filter(t=>t.fields?.some(f=>typeof f==='string'&&f.replace(/\s/g,'')===FLAG)&&t.fields.includes('證券代號'))||[];
  if(tables.length!==1)throw Error(exchange+' 先賣後買欄位尚未核驗');
  const table=tables[0],flagsIndex=table.fields.findIndex(f=>f.replace(/\s/g,'')===FLAG),codeIndex=table.fields.indexOf('證券代號');
  flags[exchange]=new Map(table.data.map(row=>[row[codeIndex],row[flagsIndex]===''?false:row[flagsIndex]===(exchange==='TWSE'?'Y':'＊')?true:null]));
 }
 return new Map(quotes.map(q=>{
  const e=long.membership.get(q.code);
  return [q.code,{date,eligible:e.eligible,restricted:e.restricted,suspended:flags[q.market].get(q.code)??null}];
 }));
}

const positive=x=>Number.isFinite(x)&&x>0;
const average=(rows,key)=>rows.reduce((total,row)=>total+row[key],0)/rows.length;
const pct=x=>Math.round(x*10000)/100;
// Thresholds are transparent research heuristics, not forecasts or orders.
export function evaluateNextDayShort({bars,date,turnover}) {
 if(!iso.test(date)||!Array.isArray(bars)||bars.length!==21||bars.at(-1)?.date!==date||bars.some((x,i)=>
  !iso.test(x.date)||x.date>date||(i>0&&x.date<=bars[i-1].date)||fields.some(k=>!positive(x[k]))||
  x.high<Math.max(x.open,x.close)||x.low>Math.min(x.open,x.close)))return {status:'PENDING',reason:'完成日 K 尚未核驗'};
 if(!positive(turnover))return {status:'PENDING',reason:'官方成交金額尚未核驗'};
 const today=bars.at(-1),prior=bars.at(-2),previous=bars.slice(0,-1),v5=average(previous.slice(-5),'volume'),ratio=today.volume/v5;
 if(today.volume<SHORT_LIMITS.todayShares||turnover<SHORT_LIMITS.turnoverNTD||v5<SHORT_LIMITS.prior5AverageShares||ratio<SHORT_LIMITS.volumeRatio)
  return {status:'FAIL',reason:'日量、均量或相對量不足'};
 const range=today.high-today.low;
 if(range<=0||today.close/prior.close<=.913)return {status:'FAIL',reason:'當日振幅不足或接近跌停'};
 const upper=(today.high-Math.max(today.open,today.close))/range;
 const position=(today.close-today.low)/range;
 const ma5=average(bars.slice(-5),'close'),ma10=average(bars.slice(-10),'close'),
  prev5=average(previous.slice(-5),'close'),prev10=average(previous.slice(-10),'close');
 const priorHigh=Math.max(...previous.slice(-10).map(x=>x.high));
 const upperRejection=today.high>=priorHigh*.98&&position<=.45&&upper>=.4&&ratio>=1.5;
 const crossed=(today.close<ma5&&prior.close>=prev5)||(today.close<ma10&&prior.close>=prev10);
 const weakTurn=today.close<prior.low&&ma5<=prev5&&today.close<ma5;
 const weakBreak=(crossed||weakTurn)&&today.close<prior.close&&today.close<today.open&&position<=.45;
 if(!upperRejection&&!weakBreak)return {status:'FAIL',reason:'未符合高檔爆量上影或短均／弱勢轉折'};
 const signal=upperRejection&&weakBreak?'高檔上影＋弱勢轉折':upperRejection?'高檔爆量上影':'短均跌破／弱勢轉折';
 return {status:'CANDIDATE',reason:'隔日盤後觀察候選',signal,close:today.close,ma5,ma10,upperPct:pct(upper),closePosPct:pct(position),volumeRatio:ratio,turnover,changePct:pct(today.close/prior.close-1),signals:Number(upperRejection)+Number(weakBreak)};
}

export async function scanNextDayShort({date,quotes,eligibility,loadVerifiedBars}) {
 if(!iso.test(date)||!Array.isArray(quotes)||!quotes.length||new Set(quotes.map(q=>q.code)).size!==quotes.length)throw Error('空方母體未核驗');
 const universe=quotes.filter(q=>ordinary(q.code)),rows=[],candidates=[];
 let initial=0,deep=0,pending=0;
 const reasons={};
 for(const q of universe){
  const e=eligibility.get(q.code);
  let result,phase=0;
  if(q.quoteDate!==date||!e||e.date!==date)result={status:'PENDING',reason:'資格或交易日不符'};
  else if(e.eligible===false||e.restricted===true||e.suspended===true)result={status:'EXCLUDED',reason:'未列官方當沖或先賣後買暫停'};
  else if(e.eligible!==true||e.restricted!==false||e.suspended!==false)result={status:'PENDING',reason:'先賣後買資格未確認'};
  else if(!positive(q.volume)||!positive(q.tradeValue))result={status:'PENDING',reason:'同日官方量額未核驗'};
  else if(q.volume<SHORT_LIMITS.todayShares||q.tradeValue<SHORT_LIMITS.turnoverNTD)result={status:'FAIL',reason:'當日成交量或金額不足'};
  else {
   initial++;phase=1;
   try{
    const h=await loadVerifiedBars(q),last=h?.bars?.at(-1);
    if(h?.verified!==true||h.code!==q.code||h.date!==date||!last||fields.some(k=>last[k]!==q[k]))throw Error('history');
    if(h.excludedReason)result={status:'EXCLUDED',reason:'非普通股'};
    else if(h.shortHistory===true)result={status:'PENDING',reason:'未滿 21 根連續有效日 K'};
    else {
     result=evaluateNextDayShort({bars:h.bars,date,turnover:q.tradeValue});
     if(result.status!=='PENDING'){deep++;phase=2;}
    }
   }catch{result={status:'PENDING',reason:'完成日 K 或最後一日量價不符'};}
  }
  if(result.status==='PENDING')pending++;
  if(result.status!=='CANDIDATE')reasons[result.reason]=(reasons[result.reason]||0)+1;
  const reasonIndex=auditReasons.indexOf(result.reason);
  if(reasonIndex<0)throw Error('空方審核原因未知');
  rows.push([q.code,statuses.indexOf(result.status),reasonIndex,phase]);
  if(result.status==='CANDIDATE'){
   const {status,reason,...facts}=result;
   candidates.push({code:q.code,market:q.market,name:q.name,...facts});
  }
 }
 candidates.sort((a,b)=>b.signals-a.signals||b.turnover-a.turnover||a.code.localeCompare(b.code));
 return {date,direction:'SHORT',rule:SHORT_RULE,rows,candidates,skippedPendingCount:pending,
  funnelStats:{universe:universe.length,initial,deep,final:candidates.length,reasons}};
}

export async function shortDigest(text){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function readNextDayShort({market,release,date,readText,verifyMarket}){
 if(!iso.test(date)||date!==market?.tradeDateIso||!await verifyMarket(market,date)||release?.date!==date||release.rule!==SHORT_RULE||
  release.marketSha256!==market.contentSha256||!hash.test(release.contentSha256)||
  release.path!=='data/nextday-short/archive/'+date+'-'+release.contentSha256+'.json')throw Error('同日當沖空封存尚未發布或未對齊');
 const raw=await readText(release.path);
 if(await shortDigest(raw)!==release.contentSha256)throw Error('當沖空封存指紋錯誤');
 const doc=JSON.parse(raw),scan=doc.scan,official=officialEligibilityUrls(date);
 const universe=new Map(market.rows.filter(q=>ordinary(q.code)).map(q=>[q.code,q]));
 if(doc.schema!==SHORT_SCHEMA||doc.marketSha256!==market.contentSha256||Object.keys(official).some(k=>doc.sources?.[k]?.url!==official[k]||!hash.test(doc.sources[k]?.sha256))||
  !hash.test(doc.historyManifestSha256)||scan?.date!==date||scan.direction!=='SHORT'||scan.rule!==SHORT_RULE||!Array.isArray(scan.rows)||
  scan.rows.length!==universe.size||!Array.isArray(scan.candidates))throw Error('當沖空來源或母體未核驗');
 const seen=new Set(),candidates=new Set(),reasons={};
 let initial=0,deep=0,pending=0;
 for(const row of scan.rows){
  if(!Array.isArray(row)||row.length!==4)throw Error('當沖空候選審核異常');
  const [code,statusIndex,reasonIndex,phase]=row,status=statuses[statusIndex],reason=auditReasons[reasonIndex];
  if(!universe.has(code)||seen.has(code)||!Number.isInteger(statusIndex)||!status||!Number.isInteger(reasonIndex)||!reason||
   ![0,1,2].includes(phase)||(status==='CANDIDATE'&&(phase!==2||reasonIndex!==13))||
   (status!=='CANDIDATE'&&reasonIndex===13)||(status==='PENDING'&&phase===2))throw Error('當沖空候選審核異常');
  seen.add(code);
  if(phase>=1)initial++;
  if(phase===2)deep++;
  if(status==='PENDING')pending++;
  if(status==='CANDIDATE')candidates.add(code);else reasons[reason]=(reasons[reason]||0)+1;
 }
 const f=scan.funnelStats;
 if(f?.universe!==universe.size||f.final!==scan.candidates.length||f.final!==candidates.size||f.initial!==initial||f.deep!==deep||
  Object.keys(f.reasons||{}).length!==Object.keys(reasons).length||Object.keys(reasons).some(key=>f.reasons[key]!==reasons[key])||
  scan.skippedPendingCount!==pending)throw Error('當沖空篩選統計異常');
 for(const row of scan.candidates){
  const q=universe.get(row.code);
  if(!candidates.delete(row.code)||row.market!==q.market||row.name!==q.name||row.close!==q.close||!positive(row.volumeRatio)||!positive(row.turnover)||
   !positive(row.ma5)||!positive(row.ma10)||![1,2].includes(row.signals)||!Number.isFinite(row.changePct)||
   ![row.upperPct,row.closePosPct].every(x=>Number.isFinite(x)&&x>=0&&x<=100))throw Error('當沖空個股證據異常');
 }
 return scan;
}
