import {LIQUIDITY_V957} from './strategy-liquidity-v957.mjs';
import {evaluateNextDay,RULE_VERSION} from './nextday-daytrade-v1.mjs';
// Adapter contract: callers must verify official eligibility and history provenance.
export async function scanNextDay({date,quotes,loadVerifiedBars,eligibility,signal,onProgress=()=>{}}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(quotes)||!quotes.length||new Set(quotes.map(q=>q.code)).size!==quotes.length)throw Error('市場母體無效');
 const auditRows=[],candidates=[];
 for(const q of quotes){
  if(signal?.aborted)throw Error('掃描已取消');
  let r;
  try{
   const e=eligibility.get(q.code);
   if(!e||e.date!==date||e.verified!==true||q.quoteDate!==date)r={status:'INSUFFICIENT_DATA',reason:'資格或行情日期未核驗'};
   else if(e.eligible===false||e.restricted===true)r={status:'EXCLUDED',reason:'當沖資格或交易限制'};
   else if(e.eligible!==true||e.restricted!==false)r={status:'INSUFFICIENT_DATA',reason:'交易資格未知'};
   else if(!Number.isFinite(q.volume)||!Number.isFinite(q.tradeValue))r={status:'INSUFFICIENT_DATA',reason:'官方量額不足'};
   else if(q.volume<LIQUIDITY_V957.minTodayShares||q.tradeValue<LIQUIDITY_V957.minDaytradeTurnoverNTD)r={status:'FAIL',reason:'流動性不足'};
   else {
    const h=await loadVerifiedBars(q,signal);
    if(h?.verified!==true||h.date!==date||h.code!==q.code)throw Error('歷史來源未核驗');
    const last=h.bars?.at(-1);
    if(!last||['open','high','low','close','volume'].some(k=>last[k]!==q[k]))throw Error('歷史末日與官方行情不符');
    if(h.excludedReason)r={status:'EXCLUDED',reason:h.excludedReason};
    else if(h.shortHistory===true)r={status:'INSUFFICIENT_HISTORY',reason:'已核驗的連續有效日K少於21根'};
    else r=evaluateNextDay({date,eligible:true,restricted:false,bars:[...h.bars.slice(0,-1),{...last,turnover:q.tradeValue}]});
   }
  }catch(e){r={status:'INSUFFICIENT_DATA',reason:String(e?.message||e)};}
  if(signal?.aborted)throw Error('掃描已取消');
  const row={...r,code:q.code,name:q.name,date,ruleVersion:RULE_VERSION};
  auditRows.push(row);if(row.status==='CANDIDATE')candidates.push(row);
  onProgress(auditRows.length,quotes.length);
  if(signal?.aborted)throw Error('掃描已取消');
 }
 candidates.sort((a,b)=>b.netRR-a.netRR||a.netRisk-b.netRisk||b.turnover-a.turnover||String(a.code).localeCompare(String(b.code)));
 const unavailable=auditRows.filter(x=>x.status==='INSUFFICIENT_DATA').length;
 const insufficientHistory=auditRows.filter(x=>x.status==='INSUFFICIENT_HISTORY').length;
 return {date,ruleVersion:RULE_VERSION,total:quotes.length,done:auditRows.length,completed:true,complete:unavailable===0,unavailable,insufficientHistory,auditRows,candidates};
}
