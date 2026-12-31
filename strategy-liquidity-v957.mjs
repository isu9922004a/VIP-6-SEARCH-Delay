import {calendarCovers} from './calendar-coverage.mjs';
import {partitionReview,RISK_POLICY} from './strategy-breakout-review-v958.mjs';
// V9.57 conservative additional admission rule, independent of pattern score.
// The caller must first verify the official snapshot and historical archive
// against their dated manifest and SHA-256 receipts. This module does not
// infer intraday liquidity, normalize incompatible scopes, or fetch data.
export const LIQUIDITY_V957 = Object.freeze({
  version: 'STRATEGY_LIQUIDITY_V957',
  minTodayShares: 1_000_000,
  minPrior5AverageShares: 1_000_000,
  minDaytradeTurnoverNTD: 50_000_000
});
const count = n => Number.isSafeInteger(n) && n >= 0;
const iso = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const sameDate = (d, expected) => d === expected || d === expected.replaceAll('-', '');
const result = (status, reasons, metrics = {}) => ({status, pass: status === 'PASS', reasons, metrics,
  policy: LIQUIDITY_V957.version});
export function evaluateStrategyLiquidity({date, code, market, quote, report, sessions, daytrade = false, verified = false} = {}) {
  if (verified !== true || !iso(date) || !/^\d{4}$/.test(code ?? '') ||
      !['TWSE', 'TPEX'].includes(market) || quote?.code !== code || quote.market !== market ||
      !sameDate(quote.quoteDate, date) || quote.volumeUnit !== 'shares' || !count(quote.volume))
    return result('DATA', ['同日官方成交股數或股票識別未核驗']);
  const metrics = {todayLots: quote.volume / 1000, prior5AverageLots: null,
    turnoverNTD: null};
  const reasons = [];
  if (quote.volume < LIQUIDITY_V957.minTodayShares) reasons.push('當日成交量未達 1,000 張');
  if (quote.tradeValueSource === 'OFFICIAL_REPORTED' && count(quote.officialTradeValue)) {
    metrics.turnoverNTD = quote.officialTradeValue;
    if (daytrade && quote.officialTradeValue < LIQUIDITY_V957.minDaytradeTurnoverNTD)
      reasons.push('當日成交金額未達 5,000 萬元');
  }
  if (reasons.length) return result('FAIL', reasons, metrics);
  if (daytrade && metrics.turnoverNTD === null) return result('DATA', ['當日官方成交金額未核驗'], metrics);
  const tail = Array.isArray(sessions) ? sessions.slice(-6) : [];
  const bars = Array.isArray(report?.dailySeries) ? report.dailySeries.slice(-6) : [];
  if (report?.stock !== code || report?.market !== market || report?.closeDate !== date ||
      report?.marketDate !== date || report?.completed !== true || report?.isComplete !== true ||
      report?.volumeUnit !== 'shares' || report?.dailySeriesMeta?.onlyCompletedBars !== true ||
      tail.length !== 6 || tail.at(-1) !== date || bars.length !== 6 ||
      !tail.every((d,i) => iso(d) && (!i || d > tail[i - 1])) ||
      !bars.every((b,i) => b?.date === tail[i] && count(b.volume)) ||
      !['open','high','low','close','volume'].every(k => bars.at(-1)[k] === quote[k]))
    return result('DATA', ['前五個交易日成交量或同日資料口徑未核驗'], metrics);
  const sum = bars.slice(0,5).reduce((total, b) => total + BigInt(b.volume), 0n);
  metrics.prior5AverageLots = Number(sum) / 5000;
  if (sum < BigInt(LIQUIDITY_V957.minPrior5AverageShares) * 5n)
    return result('FAIL', ['前五個交易日平均成交量未達 1,000 張'], metrics);
  return result('PASS', [], metrics);
}

// Browser/Worker artifact reader: authenticate the payload against both the
// already verified market snapshot and the exact research-manifest bytes.
export async function verifyLiquidityArtifact(artifact,{market,date,historyManifestHash}={}) {
  const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
  const {contentSha256,...payload}=artifact??{};
  if(!iso(date)||market?.tradeDateIso!==date||market?.marketCoverageReady!==true||
     payload.schema!==LIQUIDITY_V957.version||payload.date!==date||
     !hex(payload.snapshotHash)||payload.snapshotHash!==market.contentSha256||
     !hex(historyManifestHash)||payload.historyManifestHash!==historyManifestHash||
     !hex(contentSha256)||JSON.stringify(payload.policy)!==JSON.stringify(LIQUIDITY_V957)||
     !Array.isArray(market.rows)||market.rows.length!==market.counts?.totalRows||
     market.rows.length!==payload.universe||!payload.records||
     Object.keys(payload.records).length!==payload.universe) return null;
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)));
  if([...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('')!==contentSha256)return null;
  const seen=new Set(),counts={swing:{PASS:0,FAIL:0,DATA:0},daytrade:{PASS:0,FAIL:0,DATA:0}};
  for(const q of market.rows){
    const r=payload.records[q.code];
    if(seen.has(q.code)||r?.code!==q.code||r.market!==q.market)return null;
    seen.add(q.code);
    for(const kind of ['swing','daytrade']){
      const g=r[kind],m=g?.metrics;
      if(!g||!Object.hasOwn(counts[kind],g.status)||g.pass!==(g.status==='PASS')||
        g.policy!==LIQUIDITY_V957.version||!Array.isArray(g.reasons)||!m)return null;
      counts[kind][g.status]++;
      if(g.pass&&(!hex(r.historySha256)||q.volumeUnit!=='shares'||!count(q.volume)||
        m.todayLots!==q.volume/1000||q.volume<LIQUIDITY_V957.minTodayShares||
        !Number.isFinite(m.prior5AverageLots)||m.prior5AverageLots<LIQUIDITY_V957.minPrior5AverageShares/1000||
        (kind==='daytrade'&&(q.tradeValueSource!=='OFFICIAL_REPORTED'||!count(q.officialTradeValue)||
          m.turnoverNTD!==q.officialTradeValue||q.officialTradeValue<LIQUIDITY_V957.minDaytradeTurnoverNTD))))return null;
    }
    if(r.daytrade.pass&&!r.swing.pass)return null;
    if(payload.breakoutReviewPolicy!==undefined){
      if(payload.breakoutReviewPolicy!==RISK_POLICY)return null;
      if(r.swing.pass){const review=r.breakoutReviewV958;
        if(review?.policy!==RISK_POLICY||!['CLEAR','WAIT','DATA'].includes(review.status)||!Array.isArray(review.reasons)||!Array.isArray(review.warnings)||
           (review.status==='CLEAR'&&review.reasons.length)||(review.status!=='CLEAR'&&!review.reasons.length))return null;
      }
    }
  }
  if(JSON.stringify(counts)!==JSON.stringify(payload.counts))return null;
  return payload;
}
export const liquidityEntry=(verified,code,daytrade=false)=>verified?.records?.[code]?.[daytrade?'daytrade':'swing']??result('DATA',['同日流動性資料未核驗']);

// Derived view only: verify the original archived bytes first, then restrict
// the full ordered candidate list. Never recertify the old archive's digest
// as the derived view. Incomplete original ranks stay incomplete.
export function filterRankLiquidity(rank,verified,{daytrade=false,strategy=0}={}){
  if(!verified||verified.date!==rank?.date||!Array.isArray(rank.rows)||
     !Number.isSafeInteger(rank.formal)||rank.formal!==rank.rows.length||
     !Number.isSafeInteger(rank.unavailable)||rank.unavailable<0)return null;
  let excluded=0,pending=0;
  const liquidRows=rank.rows.filter(row=>{
    const r=liquidityEntry(verified,row.code,daytrade);
    if(r.status==='FAIL')excluded++;
    else if(!r.pass)pending++;
    return r.pass===true;
  });
  const review=partitionReview(liquidRows,verified,strategy);
  const rows=review.formal.map(x=>x.row);
  const parked=new Map([...review.waiting,...review.pending].map(x=>[x.row.code,x.review]));
  const observations=(rank.observations??[]).filter(row=>liquidityEntry(verified,row.code,daytrade).pass===true).map(row=>parked.has(row.code)?{...row,breakoutReviewV958:parked.get(row.code)}:row);
  const seen=new Set(observations.map(x=>x.code));
  for(const {row,review:r} of [...review.waiting,...review.pending])if(!seen.has(row.code)){observations.push({...row,breakoutReviewV958:r});seen.add(row.code);}
  const riskPending=review.pending.length;
  const extra={liquidityV957:{policy:LIQUIDITY_V957.version,excluded,pending,originalFormal:rank.formal,sourceSnapshot:verified.snapshotHash},
    breakoutReviewV958:{waiting:review.waiting.length,pending:riskPending},
    complete:rank.complete===true&&pending===0&&riskPending===0,formal:rows.length,unavailable:rank.unavailable+pending+riskPending,rows,top8:rows.slice(0,8),observations};
  if(rank.coverage)extra.coverage={...rank.coverage,data:(rank.coverage.data??0)+pending+riskPending,fullDataReady:rank.complete===true&&pending===0&&riskPending===0};
  if(rank.funnelStats)extra.funnelStats={...rank.funnelStats,qualified:rows.length,
    skipped:(rank.funnelStats.skipped??0)+pending+riskPending,reasons:{...rank.funnelStats.reasons,
      'V9.57 流動性不足':excluded,'V9.57 流動性待核':pending,'V9.58 等待確認':review.waiting.length,'V9.58 風險待核':riskPending}};
  return {...rank,...extra};
}

// Shared browser/Worker reader; caller supplies same-origin, bounded readText.
export async function loadVerifiedLiquidity({date,readText,market=null}={}){
  try{
    if(!market)market=JSON.parse(await readText('data/market/latest.json'));
    const [manifestText,artifactText]=await Promise.all([readText('data/research/manifest.json'),readText('data/strategy-liquidity/latest.json')]);
    const m=JSON.parse(manifestText);
    if(m.verified!==true||m.date!==date||m.snapshotContentSha256!==market.contentSha256||m.universe!==market.rows?.length)return null;
    const sha=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(manifestText));
    return verifyLiquidityArtifact(JSON.parse(artifactText),{market,date,historyManifestHash:[...new Uint8Array(sha)].map(x=>x.toString(16).padStart(2,'0')).join('')});
  }catch{return null;}
}
export function filterNativeRankLiquidity(rank,artifact,options={}){
 const formal=rank?.formal??rank?.counts?.PASS;
 if(!rank||!Array.isArray(rank.candidates)||rank.candidates.length!==formal)return null;
 const r=filterRankLiquidity({...rank,formal,rows:rank.candidates,observations:rank.observations||[]},artifact,options);
 if(!r)return null;
 const out={...r,candidates:r.rows};
 if(rank.counts?.PASS!==undefined){
  out.counts={...rank.counts,PASS:r.formal,FAIL:rank.counts.FAIL+r.liquidityV957.excluded,
    INSUFFICIENT_DATA:rank.counts.INSUFFICIENT_DATA+r.liquidityV957.pending};
  out.top8=r.top8.map(x=>x.code);
  out.zeroConfirmed=r.complete&&r.formal===0;
 }
 return out;
}
export function filterDaytradeScanLiquidity(scan,artifact){
 if(!scan||!artifact||scan.date!==artifact.date||!Array.isArray(scan.candidates))return null;
 let excluded=0,pending=0;
 const candidates=scan.candidates.filter(row=>{
  const gate=liquidityEntry(artifact,row.code,true);
  if(gate.status==='FAIL')excluded++;else if(!gate.pass)pending++;
  return gate.pass===true;
 });
 const observations=(scan.observations??[]).filter(row=>liquidityEntry(artifact,row.code,true).pass===true);
 const auditRows=Array.isArray(scan.auditRows)?scan.auditRows.map(row=>{
  if(row.status!=='CANDIDATE')return row;
  const g=liquidityEntry(artifact,row.code,true);if(g.pass)return row;
  return {...row,status:g.status==='FAIL'?'FAIL':'INSUFFICIENT_DATA',reason:g.reasons?.join('；')||'流動性資料尚未核驗'};
 }):scan.auditRows;
 const extra=Number.isSafeInteger(scan.skippedPendingCount)?{skippedPendingCount:scan.skippedPendingCount+pending,
  funnelStats:{...scan.funnelStats,final:candidates.length}}:{};
 return {...scan,...extra,candidates,observations,auditRows,complete:scan.complete===true&&pending===0,
  unavailable:(scan.unavailable??0)+pending,liquidityV957:{excluded,pending,originalFormal:scan.candidates.length}};
}

// V9.59: quant reports are watchlists, never executable signals. Validate the
// published board against the latest completed session before exposing rows.
export function latestQuantSession(index, now=new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{
    timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  }).formatToParts(now).map(p=>[p.type,p.value]));
  const today=parts.year+'-'+parts.month+'-'+parts.day, minute=Number(parts.hour)*60+Number(parts.minute);
  const c=index?.tradingCalendar, ds=c?.dates;
  if(index?.symbol!=='TAIEX'||index.completed!==true||c?.verified!==true||
     !calendarCovers(c,today)||!Array.isArray(ds)||!ds.length||
     ds.some((d,i)=>!iso(d)||(i&&d<=ds[i-1]))||ds.at(-1)<today)return null;
  const date=ds.filter(d=>d<today||(d===today&&minute>=900)).at(-1);
  return index.closeDate===date?date:null;
}
const shaQuant=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))].map(b=>b.toString(16).padStart(2,'0')).join('');
export async function verifyQuantBoard({board,schema,index,calendar,market,now=new Date()}){
  const date=latestQuantSession(index,now);
  if(!date||calendar?.verified!==true||calendar.sourceSnapshotDate!==date||
     calendar.dates?.at(-1)!==date||market?.tradeDateIso!==date||
     market.marketCoverageReady!==true||!Array.isArray(market.rows)||
     market.rows.length!==market.counts?.totalRows||
     board?.schema!==schema||board.asOf!==date||board.marketSha256!==market.contentSha256||
     calendar.sourceSnapshotHash!==market.contentSha256)return null;
  const {generatedAt,contentSha256,note,exclusionStatus,...core}=market;
  if(await shaQuant(core)!==contentSha256)return null;
  return date;
}
export function partitionQuantWatchlist(board,market,artifact,{consensus=false}={}){
  if(!artifact||artifact.date!==board?.asOf||artifact.snapshotHash!==market?.contentSha256||
     artifact.breakoutReviewPolicy!==RISK_POLICY||!Array.isArray(board.candidates))return null;
  const total=consensus?board.totalMatches:board.totalQualified;
  if(!count(total)||board.candidates.length!==Math.min(total,20))return null;
  if(consensus&&(!Array.isArray(board.activeStrategies)||board.activeStrategies.length<2))return null;
  if(!consensus&&(!count(board.evaluated)||!count(board.universe)||board.evaluated===0||
    board.evaluated<total||board.evaluated>board.universe||board.universe!==market.rows.length))return null;
  const quotes=new Map(market.rows.map(q=>[q.code,q])),seen=new Set();
  const ex=market.exclusionStatus, exReady=ex?.ready===true&&ex.date===board.asOf&&
    [ex.twseCodes,ex.tpexCodes,ex.specialCodes].every(Array.isArray);
  const excluded=new Set(exReady?[...ex.twseCodes,...ex.tpexCodes,...ex.specialCodes]:[]);
  const clear=[],waiting=[],pending=[],illiquid=[];
  for(const r of board.candidates){
    const q=quotes.get(r?.code);
    if(!q||seen.has(r.code)||r.market!==q.market||r.close!==Math.round(q.close*100)/100||
       typeof r.name!=='string'||!r.name||!Number.isFinite(r.close)||r.close<=0)return null;
    seen.add(r.code);
    const gate=artifact.records?.[r.code],rev=gate?.breakoutReviewV958;
    const labels=consensus?r.strategies:[board.schema==='HIGH_FLAG_RELAY_V1'?'12｜高檔旗形':'11｜布林壓縮'];
    if(!Array.isArray(labels)||!labels.length||labels.some(x=>typeof x!=='string')||
       (consensus&&(!Number.isSafeInteger(r.hitCount)||r.hitCount<2||r.hitCount!==labels.length||new Set(labels).size!==labels.length||
         labels.some(x=>!board.activeStrategies.some(a=>a.name===x)))))return null;
    const why={1:'符合原主升段觀察條件',2:'符合隔日做多盤前觀察條件（非即時）',3:'符合原強勢飆股量價條件',4:'符合原主力生命線條件',5:'符合原帶量突破月線條件',6:'符合原MACD+條件',10:'符合10日線N字勾觀察條件',11:'均線附近橫盤量縮，尚待突破',12:'相對大盤較強、量縮休息，尚待轉強'};
    const bullishReasons=labels.map(label=>label+'：'+(why[Number(label.split('｜')[0].trim())]||'符合原策略觀察條件'));
    const biasLabel=consensus?r.hitCount+'/'+board.activeStrategies.length+' 套偏多觀察（未入選不代表看空）':'偏多型態觀察（尚非進場訊號）';
    const row={...r,biasLabel,bullishReasons,redFlag:exReady?excluded.has(r.code):null};
    const add=(arr,status,reasons,warnings=[])=>arr.push({...row,reviewStatus:status,reviewReasons:reasons,reviewWarnings:warnings});
    if(gate?.market!==q.market||gate?.swing?.status==='DATA'||!gate?.swing){add(pending,'DATA',['流動性資料待核驗']);continue;}
    if(gate.swing.pass!==true){add(illiquid,'EXCLUDE',['未通過流動性門檻']);continue;}
    if(rev?.policy!==RISK_POLICY||!['CLEAR','WAIT','DATA'].includes(rev?.status)||rev.status==='DATA'){
      add(pending,'DATA',['同日假突破風險資料待核驗']);continue;
    }
    if(!exReady){add(pending,'DATA',['官方注意與交易限制尚未核驗'],rev.warnings);continue;}
    if(excluded.has(r.code)){add(waiting,'WAIT',['官方注意或交易限制，先觀望',...rev.reasons],rev.warnings);continue;}
    // Consensus can combine several signals that use the same underlying
    // daily prices. Risk status is not evidence of independent confirmation.
    const caution=[...rev.reasons];
    if(r.lowRrWarning===true)caution.push('接近前高賣壓，可能獲利空間相對停損風險不夠，先等待確認');
    if(Number.isFinite(rev.metrics?.ma20GapPct)&&rev.metrics.ma20GapPct>=10)caution.push('最近漲得較快，股價比20日均價高10%以上，不追高，等拉回確認');
    if(rev.status==='WAIT'||caution.length){add(waiting,'WAIT',caution,rev.warnings);continue;}
    add(clear,'CLEAR',[],rev.warnings);
  }
  return {clear,waiting,pending,illiquid,total,published:board.candidates.length,officialWarningReady:exReady,
    note:'即使沒有觸發已設定的風險，也不代表不會假突破。各名單只供收盤後觀察；隔天開盤比訊號日收盤高3%以上不追價，跌破原突破價就等股價重新站回關卡。'};
}
export async function verifyShortPerformance(perf,date,marketHash){
 const {contentSha256,...payload}=perf??{};
 if(payload.schema!=='POSTCLOSE_PERF_RISK_V959'||payload.asOf!==date||payload.marketSha256!==marketHash||
    payload.entryBasis!=='NEXT_OPEN'||payload.exitBasis!=='HORIZON_CLOSE'||
    payload.cost?.feeEachSide!==.001425||payload.cost?.sellTax!==.003||
    !Array.isArray(payload.results)||payload.results.length!==6||
    !payload.quoteSnapshotHashes||payload.quoteSnapshotHashes[date]!==marketHash||
    Object.values(payload.quoteSnapshotHashes).some(v=>!(/^[a-f0-9]{64}$/.test(v)))||
    await shaQuant(payload)!==contentSha256)return null;
 const stat=x=>x&&count(x.samples)&&count(x.breakoutSamples)&&x.breakoutSamples<=x.samples&&
   ['netPositiveRate','avgNetPct','avgMaePct','failedBreakoutRate'].every(k=>x[k]===null||Number.isFinite(x[k]))&&
   (x.samples>0?['netPositiveRate','avgNetPct','avgMaePct'].every(k=>Number.isFinite(x[k])):['netPositiveRate','avgNetPct','avgMaePct'].every(k=>x[k]===null))&&
   (x.breakoutSamples>0?Number.isFinite(x.failedBreakoutRate):x.failedBreakoutRate===null);
 if(payload.results.some((r,i)=>r.strategy!==i+1||!count(r.signals)||!count(r.archivedDays)||!count(r.partialDays)||!count(r.missingRankDays)||r.partialDays>r.archivedDays||
   ['t1','t3','t5'].some(k=>{const h=r.horizons?.[k];return !h||!stat(h.baseline)||!stat(h.avoidRisk)||!count(h.skipped)||!count(h.missing)||!count(h.immature)||
     h.baseline.samples!==h.avoidRisk.samples+h.skipped||h.baseline.samples+h.missing+h.immature!==r.signals;})))return null;
 return payload;
}
