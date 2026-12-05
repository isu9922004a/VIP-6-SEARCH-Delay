// Money basis: close × net institutional shares is an estimate; turnover is official TWD.
// The ratio requires the same stock IDs and sessions on both sides. No partial or estimated denominator.
export const RELATIVE_FLOW_MODEL='V935_RELATIVE_FLOW_V1';
const shaRx=/^[a-f0-9]{64}$/;
const boardOk=board=>board==='TWSE'||board==='TPEX';
const iso=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d);
const identity=row=>row.market+':'+row.code+':'+row.date;
const validIdentity=row=>row&&typeof row.code==='string'&&/^\d{4,6}$/.test(row.code)&&boardOk(row.market)&&iso(row.date);
const sameOhlcv=(flow,quote)=>['open','high','low','close'].every(k=>
  typeof flow[k]==='number'&&Number.isFinite(flow[k])&&flow[k]>0&&flow[k]===quote?.[k])&&
  Number.isSafeInteger(flow.volume)&&flow.volume>0&&flow.volume===quote?.volume;

export function relativeFlow({dates, members, flows, turnovers}={}){
  const unavailable=(reason,expected=null,matched=null)=>Object.freeze({
    model:RELATIVE_FLOW_MODEL,ready:false,reason,expected,matched,estimatedNetTwd:null,turnoverTwd:null,pct:null
  });
  if(!Array.isArray(dates)||!dates.length||dates.some((d,i)=>!iso(d)||(i&&d<=dates[i-1]))||
     !Array.isArray(members)||!members.length||members.some(r=>!validIdentity({...r,date:dates[0]}))||
     !Array.isArray(flows)||!Array.isArray(turnovers))return unavailable('INVALID_COHORT');
  const symbols=new Set(members.map(r=>r.market+':'+r.code));
  if(symbols.size!==members.length)return unavailable('DUPLICATE_SYMBOL');
  const expected=symbols.size*dates.length,daySet=new Set(dates);
  const selected=row=>validIdentity(row)&&symbols.has(row.market+':'+row.code)&&daySet.has(row.date);
  const flowIndex=new Map(),turnIndex=new Map();
  for(const [stream,index] of [[flows,flowIndex],[turnovers,turnIndex]]){
    for(const row of stream){
      if(!selected(row))continue;
      const key=identity(row);
      if(index.has(key))return unavailable('DUPLICATE_SECURITY_SESSION',expected);
      index.set(key,row);
    }
  }
  let matched=0,estimatedNetTwd=0,turnoverTwd=0;
  for(const [key,flow] of flowIndex){
    const quote=turnIndex.get(key);
    if(flow.verified!==true||!shaRx.test(flow.sourceSha256||'')||!Number.isSafeInteger(flow.netShares)||
       quote?.verified!==true||quote.basis!=='OFFICIAL_REPORTED'||
       !shaRx.test(flow.priceSha256||'')||quote.sourceSha256!==flow.priceSha256||
       !Number.isSafeInteger(quote.tradeValue)||quote.tradeValue<=0||!sameOhlcv(flow,quote))continue;
    const net=flow.netShares*flow.close;
    if(!Number.isFinite(net))return unavailable('INVALID_VALUE',expected,matched);
    matched++;estimatedNetTwd+=net;turnoverTwd+=quote.tradeValue;
  }
  if(matched!==expected)return unavailable('MISSING_MATCHING_OFFICIAL_TURNOVER',expected,matched);
  if(!Number.isFinite(estimatedNetTwd)||!Number.isSafeInteger(turnoverTwd))return unavailable('INVALID_VALUE',expected,matched);
  return Object.freeze({model:RELATIVE_FLOW_MODEL,ready:true,reason:null,expected,matched,estimatedNetTwd,turnoverTwd,pct:estimatedNetTwd/turnoverTwd*100});
}
