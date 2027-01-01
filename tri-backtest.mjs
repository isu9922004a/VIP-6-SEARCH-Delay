import {calendarCovers} from './calendar-coverage.mjs';

export const COMMON_RULE='近 3 月營收年增、單季營益率為正，三大法人近 5 日合計買超。須通過流動性、價格、交易限制與假突破檢查。';
export const COST_NOTE='雙邊手續費各 0.1425%、滑價各 0.1%，賣出稅 0.3%。未計最低手續費，採保守稅率。';
export const METHOD_NOTE='訊號日收盤後篩選，次一交易日開盤模擬買、收盤賣。開高達 3%、突破後開低失守前高或無法核對成交時跳過。逐筆等權，同股可入選多組。';
export const STRATEGIES=[
  {id:'a',name:'順勢站穩',rule:'收盤高於 5 日線、5 日線高於 20 日線，且 20 日線上揚。'},
  {id:'b',name:'量縮回測',rule:'符合順勢站穩，盤中回測 5 日線後收復，成交量低於前 5 日均量。'},
  {id:'c',name:'帶量突破',rule:'收盤站上前 5 日高點與 20 日線，成交量達前 5 日均量的 1.2 倍。'}
];
export const SCHEMA='TRI_RESEARCH_V1';
export const TRI_PATH='data/tri-backtest/latest.json';
const day=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const hex=h=>typeof h==='string'&&/^[0-9a-f]{64}$/.test(h);
const sha=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const rounded=n=>Math.round(n*1e6)/1e6;
const positive=n=>Number.isFinite(n)&&n>0;
export function selectGroups({close,low,ma5,ma20,prevMa20,priorHigh,volumeRatio,revenue3mYoYPct,operatingMarginPct,total5Lots}){
  if(![close,low,ma5,ma20,prevMa20,priorHigh,volumeRatio,revenue3mYoYPct,operatingMarginPct,total5Lots].every(positive))return [];
  const ids=[];
  if(close>ma5&&ma5>ma20&&ma20>prevMa20){
    ids.push('a');
    if(low<=ma5&&volumeRatio<1)ids.push('b');
  }
  if(close>priorHigh&&close>ma20&&volumeRatio>=1.2)ids.push('c');
  return ids;
}

export function tradeReturns(open,exit,close) {
  if (![open,exit,close].every(p=>Number.isFinite(p)&&p>0)) throw Error('INVALID_PRICE');
  const cost=open*1.001*(1+0.001425), proceeds=exit*0.999*(1-0.001425-0.003);
  return {grossPct:rounded((exit/open-1)*100),netPct:rounded((proceeds/cost-1)*100),redChangePct:rounded((exit/close-1)*100)};
}
export function summarizeTrades(rows){
  const trades=rows.filter(r=>r.state==='settled'),n=trades.length;
  const count=fn=>trades.filter(fn).length;
  const wins=count(r=>r.netPct>0),losses=count(r=>r.netPct<0);
  const pct=k=>n?rounded(k*100/n):null;
  return {n,days:new Set(trades.map(r=>r.date)).size,wins,losses,flat:n-wins-losses,
    winPct:pct(wins),meanPct:n?rounded(trades.reduce((sum,r)=>sum+r.netPct,0)/n):null,
    positiveHighPct:pct(count(r=>r.high>r.open)),redPct:pct(count(r=>r.exit>r.close)),
    worstPct:n?trades.reduce((m,r)=>Math.min(m,r.netPct),Infinity):null,
    skipped:rows.filter(r=>r.state==='skipped').length,pending:rows.filter(r=>r.state==='pending').length};
}
export function compareStrategies(groups,splitDate){
  const strategies=STRATEGIES.map(s=>{
    const rows=groups[s.id];
    return {...s,rows,stats:summarizeTrades(rows),train:summarizeTrades(rows.filter(r=>r.date<splitDate)),
      test:summarizeTrades(rows.filter(r=>r.date>=splitDate))};
  });
  // Freeze selection on the earlier dates only. Never rank by the validation outcome.
  const eligible=strategies.filter(s=>s.train.n>=10&&s.train.days>=3&&s.train.meanPct>0)
    .sort((a,b)=>b.train.winPct-a.train.winPct||b.train.meanPct-a.train.meanPct||a.id.localeCompare(b.id));
  return {strategies,leaderId:eligible[0]?.id??null};
}
export async function loadTriBacktest(readText,now=new Date()){
  try {
    const [payload,index,m]=await Promise.all([TRI_PATH,'data/index/TAIEX.json','data/market/latest.json']
      .map(async path=>JSON.parse(await readText(path))));
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'}).format(now);
    const c=index.tradingCalendar;
    if(index.symbol!=='TAIEX'||!index.completed||!calendarCovers(c,today)||
      !Array.isArray(c.dates)||c.dates.some((d,i)=>!day(d)||i&&d<=c.dates[i-1])||c.dates.at(-1)<today)return null;
    const expected=c.dates.filter(d=>d<today||d===today&&+now>=Date.parse(today+'T15:00:00+08:00')).at(-1);
    const {contentSha256,...body}=payload;
    const {generatedAt,note,exclusionStatus,contentSha256:hash,...market}=m;
    if(!day(expected)||index.closeDate!==expected||m.tradeDateIso!==expected||m.marketCoverageReady!==true||
      !hex(hash)||hash!==await sha(JSON.stringify(market))||payload.snapshotHash!==hash||
      payload.schema!==SCHEMA||payload.date!==expected||!day(payload.start)||!day(payload.splitDate)||
      !(payload.start<=payload.splitDate&&payload.splitDate<=expected)||
      !(Date.parse(payload.generatedAt)>=Date.parse(generatedAt)&&Date.parse(payload.generatedAt)<=+now)||
      contentSha256!==await sha(JSON.stringify(body))||!Array.isArray(payload.missing))return null;
    const dates=c.dates.filter(d=>d>=payload.start&&d<=expected);
    const verified=new Set();
    for(const source of payload.sources){
      if(!dates.includes(source.date)||verified.has(source.date)||!hex(source.sha256)||!hex(source.snapshotHash)||
        (source.date===expected?source.snapshotHash!==hash:!hex(source.settlementHash)))return null;
      verified.add(source.date);
    }
    const accounted=[...verified,...payload.missing.map(r=>r.date)].sort();
    if(JSON.stringify(accounted)!==JSON.stringify(dates))return null;
    const groups={},seenTrades=new Map();
    for(const s of payload.strategies){
      if(!STRATEGIES.some(x=>x.id===s.id)||groups[s.id]||!Array.isArray(s.rows))return null;
      groups[s.id]=s.rows;
      const seen=new Set();
      for(const r of s.rows){
        const key=r.date+r.code;
        if(!verified.has(r.date)||!selectGroups(r).includes(s.id)||seen.has(key)||!/^\d{4}$/.test(r.code)||!day(r.date)||r.date>expected||r.date<payload.start||
          !c.dates.includes(r.date)||r.nextDate!==c.dates[c.dates.indexOf(r.date)+1]||
          !day(r.fundAsOf)||r.fundAsOf>r.date||!['settled','skipped','pending'].includes(r.state)||
          ![r.close,r.ma5,r.ma20,r.volumeRatio,r.priorHigh,r.total5Lots,r.revenue3mYoYPct,r.operatingMarginPct].every(x=>Number.isFinite(x)&&x>0)||
          ![r.operatingMarginYoyPp,r.foreignLots,r.trustLots,r.dealerLots,r.totalLots].every(Number.isFinite))return null;
        if(!day(r.nextDate)||(r.state==='pending')!==(r.nextDate>expected)||
           !['TWSE','TPEX'].includes(r.market)||Math.abs(r.foreignLots+r.trustLots+r.dealerLots-r.totalLots)>1e-6||
           seenTrades.has(key)&&seenTrades.get(key)!==JSON.stringify(r))return null;
        seen.add(key);
        seenTrades.set(key,JSON.stringify(r));
        if(r.state==='settled'){
          if(!day(r.nextDate)||r.nextDate>expected||!Number.isFinite(r.high)||r.high<Math.max(r.open,r.exit))return null;
          const result=tradeReturns(r.open,r.exit,r.close);
          if(Object.keys(result).some(k=>result[k]!==r[k]))return null;
        }else if(r.netPct!=null||r.state==='pending'&&r.nextDate<=expected)return null;
      }
    }
    const result=compareStrategies(groups,payload.splitDate);
    if(payload.leaderId!==result.leaderId||JSON.stringify(result.strategies)!==JSON.stringify(payload.strategies))return null;
    return payload;
  }catch{return null;}
}
