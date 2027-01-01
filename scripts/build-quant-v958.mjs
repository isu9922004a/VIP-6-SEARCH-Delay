import {readFile, writeFile, mkdir, rename, readdir} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {buildShortPerformance,COST} from './build-short-performance-v959.mjs';
import {evaluateSqueezeLaunch,verifySqueezeLaunchBoard,SQUEEZE_LAUNCH_SCHEMA} from '../squeeze-launch-v1.mjs';
import {evaluateStrategyLiquidity,verifyLiquidityArtifact} from '../strategy-liquidity-v957.mjs';

export const SQUEEZE_SCHEMA = 'BOLLINGER_SQUEEZE_V1';
export const FLAG_SCHEMA = 'HIGH_FLAG_RELAY_V1';
export const PERF_SCHEMA = 'STRATEGY_PERF_5D_V1';
export const CONSENSUS_SCHEMA = 'STRATEGY_CONSENSUS_V1';

const round2 = n => Math.round(n * 100) / 100;
const mean = arr => arr.reduce((a, b) => a + b, 0) / arr.length;
const median = arr => {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function atr14(bars, idx) {
  if (idx < 14) return null;
  let sum = 0;
  for (let i = idx - 13; i <= idx; i++) {
    const b = bars[i], prev = bars[i - 1];
    sum += Math.max(b.high - b.low, Math.abs(b.high - prev.close), Math.abs(b.low - prev.close));
  }
  return sum / 14;
}

export function bbWidth(bars, idx, period = 20) {
  if (idx < period - 1) return null;
  const slice = bars.slice(idx - period + 1, idx + 1).map(b => b.close);
  const m = mean(slice);
  if (!(m > 0)) return null;
  const variance = slice.reduce((acc, v) => acc + (v - m) ** 2, 0) / period;
  return (4 * Math.sqrt(variance)) / m;
}

export function riskRewardTag(bars, idx, stopLoss) {
  const now = bars[idx];
  const high60 = Math.max(...bars.slice(Math.max(0, idx - 59), idx + 1).map(b => b.high));
  const atr = atr14(bars, idx) || now.close * 0.03;
  const risk = Math.max(now.close - stopLoss, now.close * 0.01);
  if (now.high >= high60 * 0.995) {
    const reward = 3 * atr;
    return {tag: 'BLUE_SKY', label: '創 3 個月新高，上方套牢少', high60: round2(high60), rr: round2(reward / risk), lowRrWarning: false};
  }
  const reward = Math.max(0, high60 - now.close);
  const rr = reward / risk;
  return {
    tag: rr < 1.4 ? 'NEAR_RESISTANCE' : 'NORMAL',
    label: rr < 1.4 ? '離前高壓力太近，小心遇壓' : '上方還有漲幅空間',
    high60: round2(high60),
    rr: round2(rr),
    lowRrWarning: rr < 1.4
  };
}

function buildRedFlagSet(market) {
  const ex = market?.exclusionStatus;
  if (!ex?.ready) return {ready: false, codes: new Set()};
  const codes = new Set([
    ...(ex.twseCodes || []),
    ...(ex.tpexCodes || []),
    ...(ex.specialCodes || [])
  ].map(String));
  return {ready: true, codes};
}

function redFlagInfo(code, redFlagSet) {
  if (!redFlagSet.ready) return {redFlag: false, safetyLabel: '官方警示待確認'};
  if (redFlagSet.codes.has(String(code))) {
    return {redFlag: true, safetyLabel: '⚠️ 官方紅燈警示（注意／處置／特殊股），建議先觀望'};
  }
  return {redFlag: false, safetyLabel: '✅ 目前無官方異常警示'};
}

export function evaluateBollingerSqueeze(raw, date, code, quote, sessions, redFlagSet) {
  const bars = raw?.dailySeries;
  if (!Array.isArray(bars) || bars.length < 80) return null;
  const t = bars.length - 1, now = bars[t];
  if (now?.date !== date) return null;

  const liq = evaluateStrategyLiquidity({date, code, market: quote.market, quote, report: raw, sessions, verified: true});
  if (liq.status === 'DATA' || !liq.pass) return null;

  const last5 = bars.slice(t - 4, t + 1);
  const avgTurn5 = mean(last5.map(b => (b.tradeValue > 0 ? b.tradeValue : b.close * (b.volume || 0))));
  if (!(avgTurn5 >= 1e8)) return null;

  const ma20 = mean(bars.slice(t - 19, t + 1).map(b => b.close));
  if (!(now.close >= ma20)) return null;

  const high60 = Math.max(...bars.slice(t - 59, t + 1).map(b => b.high));
  const distHigh60Pct = ((high60 - now.close) / high60) * 100;
  if (distHigh60Pct > 8) return null;

  const avgVol20 = mean(bars.slice(t - 19, t + 1).map(b => b.volume || 0));
  const avgVol5 = mean(bars.slice(t - 4, t + 1).map(b => b.volume || 0));
  if (!(avgVol20 > 0) || avgVol5 / avgVol20 > 0.8) return null;

  const widths = [];
  for (let i = t - 59; i <= t; i++) {
    const w = bbWidth(bars, i, 20);
    if (w !== null) widths.push(w);
  }
  if (widths.length < 40) return null;
  const curW = widths.at(-1);
  const bbPercentile = (widths.filter(w => w <= curW).length / widths.length) * 100;
  if (bbPercentile > 35) return null;

  const atr = atr14(bars, t) || now.close * 0.03;
  const stopLoss = round2(Math.max(ma20 * 0.98, now.close - 1.5 * atr));
  const space = riskRewardTag(bars, t, stopLoss);
  const flag = redFlagInfo(code, redFlagSet);

  return {
    code, name: quote.name, market: quote.market,
    industry: quote.industryName || quote.industry || '',
    close: round2(now.close), ma20: round2(ma20),
    bbWidthPct: round2(curW * 100), bbPercentile: round2(bbPercentile),
    volRatio5v20: round2(avgVol5 / avgVol20), distHigh60Pct: round2(distHigh60Pct),
    avgTurnover5Yi: round2(avgTurn5 / 1e8), atr14: round2(atr), stopLoss,
    ...space, ...flag
  };
}

export function evaluateHighFlag(raw, date, code, quote, taiexReturn20, sessions, redFlagSet) {
  const bars = raw?.dailySeries;
  if (!Array.isArray(bars) || bars.length < 62 || !Number.isFinite(taiexReturn20)) return null;
  const t = bars.length - 1, now = bars[t], prev = bars[t - 1];
  if (now?.date !== date || !(prev?.close > 0)) return null;

  const liq = evaluateStrategyLiquidity({date, code, market: quote.market, quote, report: raw, sessions, verified: true});
  if (liq.status === 'DATA' || !liq.pass) return null;

  const last5 = bars.slice(t - 4, t + 1);
  const avgTurn5 = mean(last5.map(b => (b.tradeValue > 0 ? b.tradeValue : b.close * (b.volume || 0))));
  if (!(avgTurn5 >= 1e8)) return null;

  const pct = ((now.close - prev.close) / prev.close) * 100;
  if (pct < -2.5 || pct > 2.5) return null;

  const base20 = bars[t - 20];
  if (!(base20?.close > 0)) return null;
  const ret20 = ((now.close - base20.close) / base20.close) * 100;
  const rs20 = ret20 - taiexReturn20;
  if (rs20 < 10) return null;

  const ma5 = mean(bars.slice(t - 4, t + 1).map(b => b.close));
  if (now.close < ma5 * 0.995) return null;

  const med5 = median(bars.slice(t - 5, t).map(b => b.volume || 0));
  const avg20 = mean(bars.slice(t - 19, t + 1).map(b => b.volume || 0));
  const medRatio = med5 > 0 ? (now.volume || 0) / med5 : 99;
  const avg20Ratio = avg20 > 0 ? (now.volume || 0) / avg20 : 99;
  if (medRatio > 0.75 && avg20Ratio > 0.85) return null;

  const atr = atr14(bars, t) || now.close * 0.03;
  const stopLoss = round2(Math.max(ma5 * 0.985, now.close - 1.2 * atr));
  const space = riskRewardTag(bars, t, stopLoss);
  const flag = redFlagInfo(code, redFlagSet);

  return {
    code, name: quote.name, market: quote.market,
    industry: quote.industryName || quote.industry || '',
    close: round2(now.close), pct: round2(pct), ma5: round2(ma5),
    ret20Pct: round2(ret20), rs20Pct: round2(rs20),
    medVolRatio: round2(medRatio), avgVol20Ratio: round2(avg20Ratio),
    avgTurnover5Yi: round2(avgTurn5 / 1e8), atr14: round2(atr), stopLoss,
    ...space, ...flag
  };
}

// Compute realistic forward return using next_open (skipping unbuyable limit-up locked opens)
function measureHorizon(bars, idx, horizon) {
  if (idx + horizon >= bars.length) return null;
  const signal = bars[idx], next = bars[idx + 1];
  const entry = next?.open;
  if (!(entry > 0) || !(signal?.close > 0)) return null;
  // Skip one-price limit-up locked days where retail cannot fill
  if (entry >= signal.close * 1.095 && next.high === next.low) return null;
  const fwd = bars.slice(idx + 1, idx + 1 + horizon);
  if (fwd.length < horizon) return null;
  return {
    maxGain: ((Math.max(...fwd.map(b => b.high)) - entry) / entry) * 100,
    closeRet: ((fwd[horizon - 1].close - entry) / entry) * 100,
    mae: ((Math.min(...fwd.map(b => b.low)) - entry) / entry) * 100
  };
}

function summarize(trades) {
  if (!trades.length) return {samples: 0, hit5PctRate: null, winRate: null, avgMaxGainPct: null, avgCloseReturnPct: null, avgMaePct: null};
  return {
    samples: trades.length,
    hit5PctRate: round2((trades.filter(t => t.maxGain >= 5).length / trades.length) * 100),
    winRate: round2((trades.filter(t => t.closeRet > 0).length / trades.length) * 100),
    avgMaxGainPct: round2(mean(trades.map(t => t.maxGain))),
    avgCloseReturnPct: round2(mean(trades.map(t => t.closeRet))),
    avgMaePct: round2(mean(trades.map(t => t.mae)))
  };
}

function summarizeHorizons(barsEntries) {
  const h5 = [], h10 = [], h20 = [];
  for (const {bars, idx} of barsEntries) {
    const r5 = measureHorizon(bars, idx, 5);
    if (r5) h5.push(r5);
    const r10 = measureHorizon(bars, idx, 10);
    if (r10) h10.push(r10);
    const r20 = measureHorizon(bars, idx, 20);
    if (r20) h20.push(r20);
  }
  return {
    ...summarize(h5),
    horizons: {
      t5: summarize(h5),
      t10: summarize(h10),
      t20: summarize(h20)
    }
  };
}


// #8 is a separate officially verified historical replay. Do not fabricate
// comparable samples from current per-stock series or change old rankings.
const TANGLED_HORIZONS = [1, 3, 5, 10, 20];
const TANGLED_NULL_METRICS = [
  'hit5PctRate', 'winRate', 'avgMaxGainPct', 'avgCloseReturnPct', 'avgMaePct',
  'netPositiveRate', 'avgNetPct', 'medianNetPct', 'failedBreakoutRate'
];
const TANGLED_SAMPLE_NOTE = '樣本累積中，暫不排勝率名次';
function tangledHorizon(raw) {
  if (!raw || !Number.isSafeInteger(raw.samples) || raw.samples < 0 ||
      !Number.isSafeInteger(raw.breakoutSamples) || raw.breakoutSamples < 0 ||
      TANGLED_NULL_METRICS.some(k => {
        if (k === 'failedBreakoutRate') return raw.breakoutSamples === 0 ? raw[k] !== null : !Number.isFinite(raw[k]);
        if (raw.samples === 0) return raw[k] !== null;
        return !Number.isFinite(raw[k]);
      })) return null;
  return {
    ...raw,
    rankEligible: raw.samples >= 30,
    sampleNote: raw.samples < 30 ? TANGLED_SAMPLE_NOTE : null
  };
}
function pendingTangledHorizon() {
  return {
    samples: 0, ...Object.fromEntries(TANGLED_NULL_METRICS.map(k => [k, null])),
    breakoutSamples: 0, rankEligible: false, sampleNote: TANGLED_SAMPLE_NOTE
  };
}
const tangledNote = '歷史官方價量回放（非正式封存排名與實際成交）；隔日開盤進場。舊欄位勝率與均報為未扣成本，另列扣成本勝率及均報；缺少足夠已核對樣本不排勝率名次。';
function validateBreakoutReport(report, market) {
  if (report?.schema !== 'BREAKOUT_AB_RESEARCH_V1' ||
      !market?.tradeDateIso || !market?.contentSha256 ||
      report.asOf !== market.tradeDateIso || report.marketSha256 !== market.contentSha256 ||
      report.cost?.feeEachSide !== COST.feeEachSide || report.cost?.sellTax !== COST.sellTax ||
      !Array.isArray(report.groups)) return false;
  const {contentSha256, ...body} = report;
  return contentSha256 === createHash('sha256').update(JSON.stringify(body)).digest('hex');
}
export async function loadBreakoutAB({root = process.cwd(), market, build, onVerifiedEvidence} = {}) {
  try {
    // Dynamic import keeps the main board available even if replay data or
    // its optional build dependencies are absent in a partial deployment.
    const runAB = build || (await import('./backtest-breakout-winrate.mjs')).buildBreakoutBacktest;
    const report = await runAB({root,onVerifiedEvidence});
    if (!validateBreakoutReport(report, market)) throw Error('BREAKOUT_REPLAY_SOURCE_UNVERIFIED');
    return report;
  } catch (error) {
    console.warn('起漲 A/B 歷史回放待核驗：'+error.message);
    return null;
  }
}
export async function buildTangledPerformance({root = process.cwd(), market, report, build} = {}) {
  const head = {id: 'tangled8', name: '8｜均線糾結突破', source: 'replay', cost: COST};
  try {
    const evidence = report === undefined ? await loadBreakoutAB({root,market,build}) : report;
    if (!validateBreakoutReport(evidence, market)) throw Error('TANGLED_REPLAY_SOURCE_UNVERIFIED');
    const all = evidence.groups.filter(g => g.strategy === 8);
    if (all.filter(g => g.variant === 'baseline').length !== 1) throw Error('TANGLED_BASELINE_MISSING');
    const comparisons = all.map(g => {
      const horizons = Object.fromEntries(TANGLED_HORIZONS.map(h => ['t'+h, tangledHorizon(g.horizons?.['t'+h])]));
      return Object.values(horizons).every(Boolean) ? {variant: g.variant, horizons} : null;
    }).filter(Boolean);
    const baseline = comparisons.find(g => g.variant === 'baseline');
    if (!baseline) throw Error('TANGLED_BASELINE_INCOMPLETE');
    const {t5,t10,t20} = baseline.horizons;
    return {
      ...head, ...t5, horizons: {t5,t10,t20}, netComparison: comparisons,
      verificationStatus: 'VERIFIED', note: tangledNote
    };
  } catch (error) {
    console.warn('8｜均線糾結突破歷史回放待核驗：'+error.message);
    const t5 = pendingTangledHorizon(), t10 = pendingTangledHorizon(), t20 = pendingTangledHorizon();
    return {
      ...head, ...t5, horizons: {t5,t10,t20}, netComparison: [],
      verificationStatus: 'DATA', note: '歷史回放資料尚未核對，不提供績效數字；'+TANGLED_SAMPLE_NOTE+'。'
    };
  }
}


// The original #11 observation candidates remain unchanged. This separate
// research marker needs the same verified replay corpus, today’s original
// liquidity/review receipt, and independently checked current quote and
// official exclusion date. Missing evidence means DATA, never zero hits.
export async function buildSqueezeLaunchBoard({root = process.cwd(),market,manifest,evidence,report} = {}) {
  if (!validateBreakoutReport(report,market) || !evidence ||
      evidence.referenceSha256 !== report.referenceSha256 ||
      evidence.market?.contentSha256 !== market.contentSha256) return null;
  const date=market.tradeDateIso, ex=market.exclusionStatus;
  if(ex?.ready!==true || ex.date!==date ||
      !['twseCodes','tpexCodes','specialCodes'].every(k=>Array.isArray(ex[k])&&ex[k].every(c=>/^\d{4}$/.test(c)))) return null;
  const redFlagSet=buildRedFlagSet(market);
  const dates=evidence.dates, sessions=manifest?.researchSessions;
  if (!Array.isArray(sessions)||sessions.at(-1)!==date||!Array.isArray(dates)||
      dates.length<85||JSON.stringify(sessions.slice(-85))!==JSON.stringify(dates.slice(-85))) return null;
  const manifestBytes=await readFile(resolve(root,'data/research/manifest.json'));
  const historyManifestHash=createHash('sha256').update(manifestBytes).digest('hex');
  const liquidity=await verifyLiquidityArtifact(await readJsonSafe(resolve(root,'data/strategy-liquidity/latest.json')),
      {market,date,historyManifestHash});
  if(!liquidity) return null;
  const candidates=[];
  let pending=0,evaluated=0;
  for(const q of market.rows){
    // Verified failure of admission alone is enough to rule out a marker.
    const g=liquidity.records[q.code];
    if(g?.swing?.status==='FAIL' || redFlagSet.codes.has(q.code)){evaluated++;continue;}
    const exchangeMaps=evidence.maps?.[q.market];
    if(!Array.isArray(exchangeMaps)||exchangeMaps.length!==dates.length){pending++;continue;}
    const bars=exchangeMaps.slice(-85).map(m=>m.get(q.code));
    const today=bars.at(-1);
    if(!today || today.verified!==true || q.quoteDate!==date.replaceAll('-','') ||
        q.volumeUnit!=='shares'||!['open','high','low','close','volume'].every(k=>q[k]===today[k])) {
      pending++;continue;
    }
    if(manifest.stocks?.[q.code]?.sha256!==g?.historySha256){pending++;continue;}
    const result=evaluateSqueezeLaunch({
      date,code:q.code,bars,sessions:dates.slice(-85),
      liquidity:g?.swing,review:g?.breakoutReviewV958,officialRiskClear:true,
      isContiguous:(prev,next)=>prev?.verified===true&&next?.verified===true&&next.sameBasis===true
    });
    if(result.status==='DATA'){pending++;continue;}
    evaluated++;
    if(result.status==='CONFIRMED') candidates.push({...result,name:q.name,market:q.market});
  }
  candidates.sort((a,b)=>b.volumeRatio-a.volumeRatio||a.code.localeCompare(b.code));
  return verifySqueezeLaunchBoard({
    board:{schema:SQUEEZE_LAUNCH_SCHEMA,asOf:date,marketSha256:market.contentSha256,
      referenceSha256:evidence.referenceSha256,researchOnly:true,candidates,pending,evaluated},
    market,liquidity,referenceSha256:evidence.referenceSha256,sessions
  });
}

async function writeAtomic(file, obj) {
  await mkdir(dirname(file), {recursive: true});
  await writeFile(file + '.tmp', JSON.stringify(obj, null, 2) + '\n');
  await rename(file + '.tmp', file);
}

async function readJsonSafe(path) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch { return null; }
}

async function run() {
  const root = process.cwd();
  const market = await readJsonSafe(resolve(root, 'data/market/latest.json'));
  const manifest = await readJsonSafe(resolve(root, 'data/research/manifest.json'));
  const taiex = await readJsonSafe(resolve(root, 'data/index/TAIEX.json'));
  if (!market || !manifest || !taiex) throw Error('Missing core market/research/index data');

  const date = market.tradeDateIso;
  const redFlagSet = buildRedFlagSet(market);
  const tBars = taiex.dailySeries || [];
  const taiexRetByDate = new Map();
  for (let i = 20; i < tBars.length; i++) {
    taiexRetByDate.set(tBars[i].date, ((tBars[i].close - tBars[i - 20].close) / tBars[i - 20].close) * 100);
  }
  const taiexRet20 = taiexRetByDate.get(date) ?? null;

  const rows = [...market.rows].sort((a, b) => String(a.code).localeCompare(String(b.code)));
  const quoteByCode = new Map(rows.map(r => [String(r.code), r]));
  const squeezeHits = [], flagHits = [];
  const replaySqueeze = [], replayFlag = [];
  const stockCloses = new Map();
  let evaluated = 0;

  let cursor = 0;
  await Promise.all(Array.from({length: 20}, async () => {
    while (cursor < rows.length) {
      const q = rows[cursor++];
      const e = manifest.stocks?.[q.code];
      if (!e || e.ready !== true) continue;
      const raw = await readJsonSafe(resolve(root, 'data/research', e.path));
      const bars = raw?.dailySeries;
      if (!Array.isArray(bars) || !bars.length) continue;
      evaluated++;
      const byDate = new Map();
      for (let i = 0; i < bars.length; i++) byDate.set(bars[i].date, i);
      stockCloses.set(q.code, {bars, byDate});

      const sq = evaluateBollingerSqueeze(raw, date, q.code, q, manifest.researchSessions, redFlagSet);
      if (sq) squeezeHits.push(sq);
      const fl = evaluateHighFlag(raw, date, q.code, q, taiexRet20, manifest.researchSessions, redFlagSet);
      if (fl) flagHits.push(fl);

      // Historical replay over last 30 completed sessions where next_open exists
      if (bars.length >= 90) {
        const start = Math.max(80, bars.length - 36);
        const end = bars.length - 6;
        for (let i = start; i <= end; i++) {
          const d = bars[i].date;
          const entry = bars[i].close;
          const avgT5 = mean(bars.slice(i - 4, i + 1).map(b => b.tradeValue > 0 ? b.tradeValue : b.close * (b.volume || 0)));
          if (!(avgT5 >= 1e8)) continue;
          const ma20 = mean(bars.slice(i - 19, i + 1).map(b => b.close));
          const high60 = Math.max(...bars.slice(i - 59, i + 1).map(b => b.high));
          const avgV20 = mean(bars.slice(i - 19, i + 1).map(b => b.volume || 0));
          const avgV5 = mean(bars.slice(i - 4, i + 1).map(b => b.volume || 0));
          if (entry >= ma20 && ((high60 - entry) / high60) * 100 <= 8 && avgV20 > 0 && avgV5 / avgV20 <= 0.8) {
            const ws = [];
            for (let k = i - 59; k <= i; k++) { const w = bbWidth(bars, k, 20); if (w !== null) ws.push(w); }
            if (ws.length >= 40 && (ws.filter(w => w <= ws.at(-1)).length / ws.length) * 100 <= 35) {
              replaySqueeze.push({bars, idx: i});
            }
          }
          const tRet = taiexRetByDate.get(d);
          if (Number.isFinite(tRet)) {
            const pct = ((entry - bars[i - 1].close) / bars[i - 1].close) * 100;
            const ret20 = ((entry - bars[i - 20].close) / bars[i - 20].close) * 100;
            const ma5 = mean(bars.slice(i - 4, i + 1).map(b => b.close));
            const med5 = median(bars.slice(i - 5, i).map(b => b.volume || 0));
            if (pct >= -2.5 && pct <= 2.5 && ret20 - tRet >= 10 && entry >= ma5 * 0.995 &&
                ((med5 > 0 && (bars[i].volume || 0) / med5 <= 0.75) || (avgV20 > 0 && (bars[i].volume || 0) / avgV20 <= 0.85))) {
              replayFlag.push({bars, idx: i});
            }
          }
        }
      }
    }
  }));

  let replayEvidence = null;
  const breakoutAbV1 = await loadBreakoutAB({root,market,onVerifiedEvidence: evidence=>{replayEvidence=evidence;}});
  let squeezeLaunch = null;
  try { squeezeLaunch = await buildSqueezeLaunchBoard({root,market,manifest,evidence:replayEvidence,report:breakoutAbV1}); }
  catch(error) { console.warn('11｜蓄勢剛發動待核驗：'+error.message); }

  squeezeHits.sort((a, b) => a.bbPercentile - b.bbPercentile || a.volRatio5v20 - b.volRatio5v20 || a.code.localeCompare(b.code));
  flagHits.sort((a, b) => b.rs20Pct - a.rs20Pct || a.medVolRatio - b.medVolRatio || a.code.localeCompare(b.code));

  const squeezeBoard = {
    schema: SQUEEZE_SCHEMA,
    squeezeLaunch,
    asOf: date,
    marketSha256: market.contentSha256,
    universe: rows.length,
    evaluated,
    complete: evaluated === rows.length,
    candidates: squeezeHits.slice(0, 20),
    totalQualified: squeezeHits.length,
    note: '找出股價橫盤壓縮、成交量變小、還站穩月線且離前高不遠的股票，常出現在起漲前夕。'
  };

  const flagBoard = {
    schema: FLAG_SCHEMA,
    asOf: date,
    marketSha256: market.contentSha256,
    taiexReturn20Pct: taiexRet20 !== null ? round2(taiexRet20) : null,
    universe: rows.length,
    evaluated,
    complete: evaluated === rows.length,
    candidates: flagHits.slice(0, 20),
    totalQualified: flagHits.length,
    note: '找出過去一個月比大盤強很多、最近休息量縮但守住 5 日線的股票，適合不敢追高時等二次上車。'
  };

  // Build Strategy Consensus Board (多策略同時看中)
  const hitMap = new Map();
  const addHit = (code, label) => {
    const c = String(code || '').trim();
    if (!/^\d{4,6}$/.test(c)) return;
    if (!hitMap.has(c)) hitMap.set(c, []);
    const arr = hitMap.get(c);
    if (!arr.includes(label)) arr.push(label);
  };

  const boardSources = [
    ['1｜主升段', await readJsonSafe(resolve(root, 'data/web-strategy-ranks', date, 'strategy-1.json')), o => (o.top8 || o.rows || []).map(x => x.code)],
    ['2｜隔日當沖', await readJsonSafe(resolve(root, 'data/web-strategy-ranks', date, 'strategy-2.json')), o => (o.top8 || o.rows || []).map(x => x.code)],
    ['3｜強勢飆股', await readJsonSafe(resolve(root, 'data/web-strategy-ranks', date, 'strategy-3.json')), o => (o.top8 || o.rows || []).map(x => x.code)],
    ['4｜主力生命線', await readJsonSafe(resolve(root, 'data/main-force-lifeline/latest.json')), o => o.date === date ? (o.top8 || []).map(x => x.code) : []],
    ['5｜帶量突破月線', await readJsonSafe(resolve(root, 'data/low-base-breakout/latest.json')), o => o.date === date ? (o.candidates || []).map(x => x.code) : []],
    ['6｜強化 MACD+', await readJsonSafe(resolve(root, 'data/enhanced-macd/latest.json')), o => o.date === date ? (o.result?.top8 || o.result?.qualified?.slice(0, 8) || []).map(x => x.code) : []],
    ['10｜10天均線N字勾', await readJsonSafe(resolve(root, 'data/n-hook/latest.json')), o => o.asOf === date ? (o.candidates || []).map(x => x.code) : []],
    ['11｜布林壓縮', squeezeBoard, o => o.candidates.map(x => x.code)],
    ['12｜高檔旗形', flagBoard, o => o.candidates.map(x => x.code)]
  ];

  const activeStrategies = [];
  for (const [label, data, picker] of boardSources) {
    if (!data) continue;
    const codes = picker(data);
    activeStrategies.push({name: label, count: codes.length});
    for (const c of codes) addHit(c, label);
  }

  const consensusItems = [];
  for (const [code, strategies] of hitMap.entries()) {
    if (strategies.length < 2) continue;
    const q = quoteByCode.get(code);
    if (!q) continue;
    const sc = stockCloses.get(code);
    let stopLoss = null, space = {tag: 'NORMAL', label: '參考個股圖表', high60: null, rr: null, lowRrWarning: false};
    if (sc && sc.bars.length >= 20) {
      const idx = sc.bars.length - 1;
      const atr = atr14(sc.bars, idx) || q.close * 0.03;
      stopLoss = round2(q.close - 1.5 * atr);
      space = riskRewardTag(sc.bars, idx, stopLoss);
    }
    const flag = redFlagInfo(code, redFlagSet);
    consensusItems.push({
      code,
      name: q.name,
      market: q.market,
      industry: q.industryName || q.industry || '',
      close: round2(q.close),
      pct: Number.isFinite(q.pct) ? round2(q.pct) : null,
      hitCount: strategies.length,
      strategies,
      stopLoss,
      ...space,
      ...flag,
      plainSummary: `同時被 ${strategies.length} 種選股方法看中（${strategies.join('、')}）`
    });
  }
  consensusItems.sort((a, b) => Number(a.redFlag) - Number(b.redFlag) || b.hitCount - a.hitCount || a.code.localeCompare(b.code));

  const consensusBoard = {
    schema: CONSENSUS_SCHEMA,
    squeezeLaunch,
    asOf: date,
    marketSha256: market.contentSha256,
    activeStrategies,
    redFlagCheckReady: redFlagSet.ready,
    totalMatches: consensusItems.length,
    candidates: consensusItems.slice(0, 20),
    note: '這裡列出今天「同時被 2 種以上選股方法挑中」的股票，並自動幫你檢查有沒有官方注意／處置紅燈。'
  };

  // Compute T+5 / T+10 / T+20 next_open performance for strategies 1-6 from archives
  const rankEntries = {1: [], 2: [], 3: [], 4: [], 5: [], 6: []};
  let dateDirs = [];
  try {
    dateDirs = (await readdir(resolve(root, 'data/web-strategy-ranks'))).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  } catch {}
  for (const d of dateDirs) {
    for (let n = 1; n <= 6; n++) {
      const obj = await readJsonSafe(resolve(root, 'data/web-strategy-ranks', d, 'strategy-' + n + '.json'));
      if (!obj) continue;
      const list = Array.isArray(obj.top8) && obj.top8.length ? obj.top8 : (Array.isArray(obj.rows) ? obj.rows.slice(0, 8) : []);
      const seen = new Set();
      for (const item of list) {
        const code = String(item?.code || '');
        if (!code || seen.has(code)) continue;
        seen.add(code);
        const sc = stockCloses.get(code);
        if (!sc) continue;
        const idx = sc.byDate.get(d);
        if (idx === undefined) continue;
        rankEntries[n].push({bars: sc.bars, idx});
      }
    }
  }

  const calendar = await readJsonSafe(resolve(root, 'data/market/research-calendar.json'));
  let shortHorizonV959 = null;
  try { shortHorizonV959 = await buildShortPerformance({root,market,calendar}); }
  catch (error) { console.warn('短線績效待核驗：'+error.message); }
  const tangled8 = await buildTangledPerformance({root,market,report:breakoutAbV1});
  const perfBoard = {
    schema: PERF_SCHEMA,
    breakoutAbV1,
    shortHorizonV959,
    asOf: date,
    marketSha256: market.contentSha256,
    entryBasis: 'NEXT_OPEN',
    window: '隔天開盤價買進（跳過買不到的漲停開盤），統計 1 週／2 週／1 個月成績',
    strategies: [
      {id: 'squeeze11', name: '11｜布林壓縮蓄勢', source: 'replay', ...summarizeHorizons(replaySqueeze)},
      {id: 'flag12', name: '12｜高檔縮量旗形', source: 'replay', ...summarizeHorizons(replayFlag)},
      {id: 'momentum1', name: '1｜主升段', source: 'archive', ...summarizeHorizons(rankEntries[1])},
      {id: 'daytrade2', name: '2｜隔日做多當沖', source: 'archive', ...summarizeHorizons(rankEntries[2])},
      {id: 'strong3', name: '3｜強勢飆股', source: 'archive', ...summarizeHorizons(rankEntries[3])},
      {id: 'mainforce4', name: '4｜主力生命線', source: 'archive', ...summarizeHorizons(rankEntries[4])},
      {id: 'lowbase5', name: '5｜帶量突破月線', source: 'archive', ...summarizeHorizons(rankEntries[5])},
      {id: 'macd6', name: '6｜強化 MACD+', source: 'archive', ...summarizeHorizons(rankEntries[6])},
      tangled8
    ],
    note: '用「隔天開盤價」當買價，比收盤價更接近真實買得到的情況；未扣手續費與證交稅，僅供參考。'
  };

  await Promise.all([
    writeAtomic(resolve(root, 'data/bollinger-squeeze/latest.json'), squeezeBoard),
    writeAtomic(resolve(root, 'data/high-flag/latest.json'), flagBoard),
    writeAtomic(resolve(root, 'data/consensus/latest.json'), consensusBoard),
    writeAtomic(resolve(root, 'data/perf-5d/latest.json'), perfBoard)
  ]);

  console.log(JSON.stringify({
    date, evaluated,
    consensus: consensusBoard.totalMatches,
    squeeze11: squeezeBoard.totalQualified,
    flag12: flagBoard.totalQualified,
    perf: perfBoard.strategies.map(s => ({id: s.id, t5: s.horizons.t5.samples, t10: s.horizons.t10.samples, t20: s.horizons.t20.samples}))
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await run();
