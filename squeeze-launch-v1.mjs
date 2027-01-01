// #11 two-stage research overlay; never changes strategy eligibility, ranking or scoring.
const avg = xs => xs.reduce((s, n) => s + n, 0) / xs.length;
const iso = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
const positive = x => Number.isFinite(x) && x > 0;
const validBar = b => b && iso(b.date) && ['open','high','low','close'].every(k => positive(b[k])) &&
  b.high >= Math.max(b.open,b.close) && b.low <= Math.min(b.open,b.close) &&
  Number.isSafeInteger(b.volume) && b.volume > 0;
const base = (status, reason, fields = {}) => ({
  status, reason, researchOnly:true, tradeAllowed:false, ...fields
});
const WIDTH_WINDOW = 80;
const OBSERVATION_DAYS = 5;

// Reproduce the existing #11 observation predicate on a past-only 80-session
// window, including original V9.57 share-volume gates and turnover proxy.
// This is replay evidence, not a claim that an archived list contained the code.
export function replaySqueezeObservation(window) {
  if (!Array.isArray(window) || window.length !== WIDTH_WINDOW ||
      !window.every(validBar)) return null;
  const now = window.at(-1);
  const prior = window.slice(-6,-1), last5 = window.slice(-5);
  if (now.volume < 1e6 || avg(prior.map(b => b.volume)) < 1e6) return null;
  if (avg(last5.map(b => positive(b.tradeValue) ? b.tradeValue : b.close*b.volume)) < 1e8) return null;
  const ma20 = avg(window.slice(-20).map(b => b.close));
  const high60 = Math.max(...window.slice(-60).map(b => b.high));
  const vol20 = avg(window.slice(-20).map(b => b.volume));
  const volRatio = avg(last5.map(b => b.volume))/vol20;
  if (now.close < ma20 || (high60-now.close)/high60*100 > 8 || volRatio > .8) return null;
  const widths = [];
  for(let i=20;i<80;i++) {
    const closes=window.slice(i-19,i+1).map(b=>b.close), m=avg(closes);
    widths.push(4*Math.sqrt(avg(closes.map(c=>(c-m)**2)))/m);
  }
  const percentile=widths.filter(w=>w<=widths.at(-1)).length/widths.length*100;
  if(percentile>35) return null;
  return {date:now.date, percentile, volRatio, ma20, high60};
}

// Verification is delegated to the caller, which must check official archive
// SHA receipts and quote scope before supplying either referenceChanges or
// isContiguous. Supplying neither is not evidence of continuity. No future
// bars/dates are read by stage-1 or stage-2 calculations.
export function evaluateSqueezeLaunch({date, code, bars, sessions, liquidity, review,
    officialRiskClear, referenceChanges, isContiguous}={}) {
  if(!iso(date) || !/^\d{4}$/.test(code??'') || !Array.isArray(bars) || !Array.isArray(sessions))
    return base('DATA','日期或股票資料待核對');
  const d=sessions.indexOf(date), i=bars.findIndex(b=>b?.date===date);
  const need=WIDTH_WINDOW+OBSERVATION_DAYS;
  if(d<need-1 || i<need-1) return base('DATA','至少需要85個可比交易日日線');
  const window=bars.slice(i-need+1,i+1), dates=sessions.slice(d-need+1,d+1);
  if(!dates.every((x,j)=>iso(x)&&(!j || x>dates[j-1])) ||
      !window.every((b,j)=>validBar(b)&&b.date===dates[j]))
    return base('DATA','歷史行情不連續或日線欄位待核對');
  for(let j=1;j<window.length;j++){
    const prev=window[j-1], next=window[j];
    if(typeof isContiguous==='function') {
      if(isContiguous(prev,next)!==true) return base('DATA','價格基準或除權息待核對');
    } else {
      const change=referenceChanges instanceof Map ? referenceChanges.get(next.date) : undefined;
      if(!Number.isFinite(change)||Math.abs(next.close-change-prev.close)>.011)
        return base('DATA','價格基準或除權息待核對');
    }
  }
  if(liquidity?.status==='DATA' || !liquidity || review?.status==='DATA' ||
      !review || typeof officialRiskClear!=='boolean')
    return base('DATA','原流動性、突破風險或官方警示待核對');
  if(liquidity.status!=='PASS' || liquidity.pass!==true)
    return base('WAIT','原流動性條件未通過');
  if(review.status!=='CLEAR' || officialRiskClear!==true)
    return base('WAIT','原突破風險或官方警示未通過');
  const now=window.at(-1), prior=window.slice(-6,-1);
  const level=Math.max(...prior.map(b=>b.high));
  const ratio=now.volume/avg(prior.map(b=>b.volume));
  const range=now.high-now.low;
  if(!(range>0)) return base('NONE','當日一價或無波動，暫不判定發動');
  const closeLocation=(now.close-now.low)/range;
  const upperShadowRatio=(now.high-Math.max(now.open,now.close))/range;
  const ma20=avg(window.slice(-20).map(b=>b.close));
  const prevMa20=avg(window.slice(-21,-1).map(b=>b.close));
  const gapPct=(now.close/ma20-1)*100;
  if(now.volume<1e6 || ratio<1.5 || now.close<=level ||
      closeLocation<.65 || upperShadowRatio>.3 || !(ma20>prevMa20) || gapPct>=8)
    return base('NONE','尚未同時符合放量、收盤突破及防追高條件');
  let observation=null;
  for(let ago=1;ago<=OBSERVATION_DAYS;ago++){
    const end=window.length-ago;
    observation=replaySqueezeObservation(window.slice(end-WIDTH_WINDOW,end));
    if(observation) break;
  }
  if(!observation) return base('NONE','前1～5個交易日未重現橫盤蓄勢條件');
  return base('CONFIRMED','蓄勢剛發動（收盤突破確認；研究觀察）',{
    code,date,observationDate:observation.date,observationSource:'replay',
    close:now.close,prior5High:level, defensePrice:level,
    // Exact arithmetic threshold; not rounded to an executable tick.
    noChasePrice:Number((now.close*1.03).toFixed(8)),
    defenseNote:'收盤跌回前5日高點，這次突破失效；原結構停損及風控仍須保留。',
    noChaseNote:'隔日開高達3%先不追；開盤跌破前高先等收盤重新站回。',
    volumeRatio:ratio,closeLocation,upperShadowRatio,ma20GapPct:gapPct,observation
  });
}

export const SQUEEZE_LAUNCH_SCHEMA='SQUEEZE_LAUNCH_RESEARCH_V1';
const hex = x => typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(b));
const equalDate=(a,b)=>a===b || a===b.replaceAll('-','');

// Fail closed for stale/missing/malformed opt-in extension. The outer board's
// normal source verifier must run first. liquidity and referenceSha256 MUST be
// supplied from independent source validation, not from this extension itself.
// The caller does not treat a missing extension as zero qualifying launches.
export function verifySqueezeLaunchBoard({board,market,liquidity,referenceSha256,sessions}={}){
  const date=market?.tradeDateIso;
  if(!iso(date)||market.marketCoverageReady!==true||!hex(market.contentSha256)||
    !hex(referenceSha256)||!Array.isArray(market.rows)||!Array.isArray(sessions)||
    sessions.at(-1)!==date||!sessions.every((d,i)=>iso(d)&&(!i||d>sessions[i-1]))||
    liquidity?.date!==date||liquidity.snapshotHash!==market.contentSha256||
    board?.schema!==SQUEEZE_LAUNCH_SCHEMA||board.asOf!==date||
    board.marketSha256!==market.contentSha256||board.referenceSha256!==referenceSha256||
    board.researchOnly!==true||!Array.isArray(board.candidates)||
    !Number.isSafeInteger(board.pending)||board.pending<0||
    !Number.isSafeInteger(board.evaluated)||board.evaluated<board.candidates.length||
    board.evaluated+board.pending>market.rows.length||
    market.exclusionStatus?.ready!==true) return null;
  const excluded=new Set([...(market.exclusionStatus.twseCodes||[]),
    ...(market.exclusionStatus.tpexCodes||[]),...(market.exclusionStatus.specialCodes||[])].map(String));
  const quotes=new Map(market.rows.map(q=>[q.code,q])), seen=new Set();
  for(const r of board.candidates){
    const q=quotes.get(r?.code), g=liquidity.records?.[r?.code];
    const observationAgo=sessions.length-1-sessions.indexOf(r?.observationDate);
    if(!q||seen.has(r.code)||excluded.has(r.code)||g?.code!==r.code||g.market!==q.market||
      g.swing?.status!=='PASS'||g.swing?.pass!==true||g.breakoutReviewV958?.status!=='CLEAR'||
      r.status!=='CONFIRMED'||r.date!==date||r.researchOnly!==true||r.tradeAllowed!==false||
      r.observationSource!=='replay'||observationAgo<1||observationAgo>5||
      r.market!==q.market||r.name!==q.name||!equalDate(q.quoteDate,date)||
      r.close!==q.close||q.volumeUnit!=='shares'||q.volume<1e6||
      !positive(r.prior5High)||r.prior5High>=q.close||r.defensePrice!==r.prior5High||
      !near(r.noChasePrice,q.close*1.03)||!Number.isFinite(r.volumeRatio)||r.volumeRatio<1.5||
      !Number.isFinite(r.closeLocation)||r.closeLocation<.65||r.closeLocation>1||
      !Number.isFinite(r.upperShadowRatio)||r.upperShadowRatio<0||r.upperShadowRatio>.3||
      !Number.isFinite(r.ma20GapPct)||r.ma20GapPct>=8) return null;
    const wick=(q.high-Math.max(q.open,q.close))/(q.high-q.low);
    const pos=(q.close-q.low)/(q.high-q.low);
    if(!near(wick,r.upperShadowRatio)||!near(pos,r.closeLocation)||
      !near(g.breakoutReviewV958.metrics?.prior5High,r.prior5High)||
      !near(g.breakoutReviewV958.metrics?.volumeRatio,r.volumeRatio)) return null;
    seen.add(r.code);
  }
  return board;
}

