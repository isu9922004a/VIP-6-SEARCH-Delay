import {readFile, writeFile, mkdir, rename, readdir} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {evaluateStrategyLiquidity} from '../strategy-liquidity-v957.mjs';

export const SQUEEZE_SCHEMA = 'BOLLINGER_SQUEEZE_V1';
export const FLAG_SCHEMA = 'HIGH_FLAG_RELAY_V1';
export const PERF_SCHEMA = 'STRATEGY_PERF_5D_V1';

const round2 = n => Math.round(n * 100) / 100;
const round4 = n => Math.round(n * 10000) / 10000;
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
    const tr = Math.max(b.high - b.low, Math.abs(b.high - prev.close), Math.abs(b.low - prev.close));
    sum += tr;
  }
  return sum / 14;
}

export function bbWidth(bars, idx, period = 20) {
  if (idx < period - 1) return null;
  const slice = bars.slice(idx - period + 1, idx + 1).map(b => b.close);
  const m = mean(slice);
  if (!(m > 0)) return null;
  const variance = slice.reduce((acc, v) => acc + (v - m) ** 2, 0) / period;
  const std = Math.sqrt(variance);
  return (4 * std) / m; // (upper - lower) / middle for 2 std
}

export function riskRewardTag(bars, idx, stopLoss) {
  const now = bars[idx];
  const high60 = Math.max(...bars.slice(Math.max(0, idx - 59), idx + 1).map(b => b.high));
  const atr = atr14(bars, idx) || now.close * 0.03;
  const risk = Math.max(now.close - stopLoss, now.close * 0.01);
  if (now.high >= high60 * 0.995) {
    const reward = 3 * atr;
    return {tag: 'BLUE_SKY', label: 'Blue-Sky 無套牢壓', high60: round2(high60), rr: round2(reward / risk), lowRrWarning: false};
  }
  const reward = Math.max(0, high60 - now.close);
  const rr = reward / risk;
  return {
    tag: rr < 1.4 ? 'NEAR_RESISTANCE' : 'NORMAL',
    label: rr < 1.4 ? '上方壓力過近（RR<1.4）' : '區間空間正常',
    high60: round2(high60),
    rr: round2(rr),
    lowRrWarning: rr < 1.4
  };
}

export function evaluateBollingerSqueeze(raw, date, code, quote, sessions) {
  const bars = raw?.dailySeries;
  if (!Array.isArray(bars) || bars.length < 80) return null;
  const t = bars.length - 1;
  const now = bars[t];
  if (now?.date !== date) return null;

  const liq = evaluateStrategyLiquidity({date, code, market: quote.market, quote, report: raw, sessions, verified: true});
  if (liq.status === 'DATA' || !liq.pass) return null;

  // 5-day average turnover >= 1e8 NTD
  const last5 = bars.slice(t - 4, t + 1);
  const avgTurn5 = mean(last5.map(b => (b.tradeValue > 0 ? b.tradeValue : b.close * (b.volume || 0))));
  if (!(avgTurn5 >= 1e8)) return null;

  // Close >= MA20
  const ma20 = mean(bars.slice(t - 19, t + 1).map(b => b.close));
  if (!(now.close >= ma20)) return null;

  // Distance to 60D high <= 8%
  const high60 = Math.max(...bars.slice(t - 59, t + 1).map(b => b.high));
  const distHigh60Pct = ((high60 - now.close) / high60) * 100;
  if (distHigh60Pct > 8) return null;

  // 5D average volume <= 20D average volume * 0.80
  const vols20 = bars.slice(t - 19, t + 1).map(b => b.volume || 0);
  const avgVol20 = mean(vols20);
  const avgVol5 = mean(bars.slice(t - 4, t + 1).map(b => b.volume || 0));
  if (!(avgVol20 > 0) || avgVol5 / avgVol20 > 0.8) return null;

  // 60-day Bollinger Bandwidth percentile <= 35%
  const widths = [];
  for (let i = t - 59; i <= t; i++) {
    const w = bbWidth(bars, i, 20);
    if (w !== null) widths.push(w);
  }
  if (widths.length < 40) return null;
  const curW = widths.at(-1);
  const rank = widths.filter(w => w <= curW).length;
  const bbPercentile = (rank / widths.length) * 100;
  if (bbPercentile > 35) return null;

  const atr = atr14(bars, t) || now.close * 0.03;
  const stopLoss = round2(Math.max(ma20 * 0.98, now.close - 1.5 * atr));
  const space = riskRewardTag(bars, t, stopLoss);
  const volRatio = avgVol5 / avgVol20;

  return {
    code,
    name: quote.name,
    market: quote.market,
    industry: quote.industryName || quote.industry || '',
    close: round2(now.close),
    ma20: round2(ma20),
    bbWidthPct: round2(curW * 100),
    bbPercentile: round2(bbPercentile),
    volRatio5v20: round2(volRatio),
    distHigh60Pct: round2(distHigh60Pct),
    avgTurnover5Yi: round2(avgTurn5 / 1e8),
    atr14: round2(atr),
    stopLoss,
    ...space
  };
}

export function evaluateHighFlag(raw, date, code, quote, taiexReturn20, sessions) {
  const bars = raw?.dailySeries;
  if (!Array.isArray(bars) || bars.length < 62 || !Number.isFinite(taiexReturn20)) return null;
  const t = bars.length - 1;
  const now = bars[t], prev = bars[t - 1];
  if (now?.date !== date || !(prev?.close > 0)) return null;

  const liq = evaluateStrategyLiquidity({date, code, market: quote.market, quote, report: raw, sessions, verified: true});
  if (liq.status === 'DATA' || !liq.pass) return null;

  // 5-day average turnover >= 1e8 NTD
  const last5 = bars.slice(t - 4, t + 1);
  const avgTurn5 = mean(last5.map(b => (b.tradeValue > 0 ? b.tradeValue : b.close * (b.volume || 0))));
  if (!(avgTurn5 >= 1e8)) return null;

  // Daily change in [-2.5%, +2.5%]
  const pct = ((now.close - prev.close) / prev.close) * 100;
  if (pct < -2.5 || pct > 2.5) return null;

  // 20-day Relative Strength (RS) vs TAIEX >= 10%
  const base20 = bars[t - 20];
  if (!(base20?.close > 0)) return null;
  const ret20 = ((now.close - base20.close) / base20.close) * 100;
  const rs20 = ret20 - taiexReturn20;
  if (rs20 < 10) return null;

  // Hold above MA5 * 0.995
  const ma5 = mean(bars.slice(t - 4, t + 1).map(b => b.close));
  if (now.close < ma5 * 0.995) return null;

  // Volume contraction: today vol <= 0.75 * median(prev 5 vols) OR <= 0.85 * avg20 vol
  const prev5Vols = bars.slice(t - 5, t).map(b => b.volume || 0);
  const med5 = median(prev5Vols);
  const avg20 = mean(bars.slice(t - 19, t + 1).map(b => b.volume || 0));
  const medRatio = med5 > 0 ? (now.volume || 0) / med5 : 99;
  const avg20Ratio = avg20 > 0 ? (now.volume || 0) / avg20 : 99;
  if (medRatio > 0.75 && avg20Ratio > 0.85) return null;

  const atr = atr14(bars, t) || now.close * 0.03;
  const stopLoss = round2(Math.max(ma5 * 0.985, now.close - 1.2 * atr));
  const space = riskRewardTag(bars, t, stopLoss);

  return {
    code,
    name: quote.name,
    market: quote.market,
    industry: quote.industryName || quote.industry || '',
    close: round2(now.close),
    pct: round2(pct),
    ma5: round2(ma5),
    ret20Pct: round2(ret20),
    rs20Pct: round2(rs20),
    medVolRatio: round2(medRatio),
    avgVol20Ratio: round2(avg20Ratio),
    avgTurnover5Yi: round2(avgTurn5 / 1e8),
    atr14: round2(atr),
    stopLoss,
    ...space
  };
}

function summarizeOutcomes(trades) {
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

async function writeAtomic(file, obj) {
  await mkdir(dirname(file), {recursive: true});
  await writeFile(file + '.tmp', JSON.stringify(obj, null, 2) + '\n');
  await rename(file + '.tmp', file);
}

async function run() {
  const root = process.cwd();
  const market = JSON.parse(await readFile(resolve(root, 'data/market/latest.json'), 'utf8'));
  const manifest = JSON.parse(await readFile(resolve(root, 'data/research/manifest.json'), 'utf8'));
  const taiex = JSON.parse(await readFile(resolve(root, 'data/index/TAIEX.json'), 'utf8'));
  const date = market.tradeDateIso;
  const tBars = taiex.dailySeries || [];
  const tIdx = tBars.findIndex(b => b.date === date);
  const taiexRetByDate = new Map();
  for (let i = 20; i < tBars.length; i++) {
    taiexRetByDate.set(tBars[i].date, ((tBars[i].close - tBars[i - 20].close) / tBars[i - 20].close) * 100);
  }
  const taiexRet20 = taiexRetByDate.get(date) ?? (tIdx >= 20 ? ((tBars[tIdx].close - tBars[tIdx - 20].close) / tBars[tIdx - 20].close) * 100 : null);

  const rows = [...market.rows].sort((a, b) => String(a.code).localeCompare(String(b.code)));
  const squeezeHits = [], flagHits = [];
  const replaySqueeze = [], replayFlag = [];
  let evaluated = 0;

  // Map research stocks by code for 5-day forward lookup on archived days
  const stockCloses = new Map();
  let cursor = 0;
  await Promise.all(Array.from({length: 20}, async () => {
    while (cursor < rows.length) {
      const q = rows[cursor++];
      const e = manifest.stocks?.[q.code];
      if (!e || e.ready !== true) continue;
      let raw;
      try { raw = JSON.parse(await readFile(resolve(root, 'data/research', e.path), 'utf8')); }
      catch { continue; }
      const bars = raw?.dailySeries;
      if (!Array.isArray(bars) || !bars.length) continue;
      evaluated++;
      const byDate = new Map();
      for (let i = 0; i < bars.length; i++) byDate.set(bars[i].date, i);
      stockCloses.set(q.code, {bars, byDate});

      const sq = evaluateBollingerSqueeze(raw, date, q.code, q, manifest.researchSessions);
      if (sq) squeezeHits.push(sq);
      const fl = evaluateHighFlag(raw, date, q.code, q, taiexRet20, manifest.researchSessions);
      if (fl) flagHits.push(fl);

      // Historical 5-day replay over the last 20 completed sessions where t+5 exists
      if (bars.length >= 90) {
        const start = Math.max(80, bars.length - 26);
        const end = bars.length - 6; // ensures i+5 exists
        for (let i = start; i <= end; i++) {
          const d = bars[i].date;
          const entry = bars[i].close;
          const fwd = bars.slice(i + 1, i + 6);
          if (!(entry > 0) || fwd.length < 5) continue;
          const maxHigh = Math.max(...fwd.map(b => b.high));
          const minLow = Math.min(...fwd.map(b => b.low));
          const outcome = {
            date: d,
            code: q.code,
            maxGain: ((maxHigh - entry) / entry) * 100,
            closeRet: ((fwd[4].close - entry) / entry) * 100,
            mae: ((minLow - entry) / entry) * 100
          };
          // Quick replay checks using the same core filters (no liquidity re-fetch needed for replay)
          const avgT5 = mean(bars.slice(i - 4, i + 1).map(b => b.tradeValue > 0 ? b.tradeValue : b.close * (b.volume || 0)));
          if (avgT5 >= 1e8) {
            const ma20 = mean(bars.slice(i - 19, i + 1).map(b => b.close));
            const high60 = Math.max(...bars.slice(i - 59, i + 1).map(b => b.high));
            const avgV20 = mean(bars.slice(i - 19, i + 1).map(b => b.volume || 0));
            const avgV5 = mean(bars.slice(i - 4, i + 1).map(b => b.volume || 0));
            if (entry >= ma20 && ((high60 - entry) / high60) * 100 <= 8 && avgV20 > 0 && avgV5 / avgV20 <= 0.8) {
              const ws = [];
              for (let k = i - 59; k <= i; k++) { const w = bbWidth(bars, k, 20); if (w !== null) ws.push(w); }
              if (ws.length >= 40) {
                const curW = ws.at(-1);
                if ((ws.filter(w => w <= curW).length / ws.length) * 100 <= 35) replaySqueeze.push(outcome);
              }
            }
            const tRet = taiexRetByDate.get(d);
            if (Number.isFinite(tRet)) {
              const prevC = bars[i - 1].close;
              const pct = ((entry - prevC) / prevC) * 100;
              const ret20 = ((entry - bars[i - 20].close) / bars[i - 20].close) * 100;
              const ma5 = mean(bars.slice(i - 4, i + 1).map(b => b.close));
              const med5 = median(bars.slice(i - 5, i).map(b => b.volume || 0));
              if (pct >= -2.5 && pct <= 2.5 && ret20 - tRet >= 10 && entry >= ma5 * 0.995 &&
                  ((med5 > 0 && (bars[i].volume || 0) / med5 <= 0.75) || (avgV20 > 0 && (bars[i].volume || 0) / avgV20 <= 0.85))) {
                replayFlag.push(outcome);
              }
            }
          }
        }
      }
    }
  }));

  // Sort candidates
  squeezeHits.sort((a, b) => a.bbPercentile - b.bbPercentile || a.volRatio5v20 - b.volRatio5v20 || a.code.localeCompare(b.code));
  flagHits.sort((a, b) => b.rs20Pct - a.rs20Pct || a.medVolRatio - b.medVolRatio || a.code.localeCompare(b.code));

  const squeezeBoard = {
    schema: SQUEEZE_SCHEMA,
    asOf: date,
    marketSha256: market.contentSha256,
    universe: rows.length,
    evaluated,
    complete: evaluated === rows.length,
    candidates: squeezeHits.slice(0, 20),
    totalQualified: squeezeHits.length,
    note: '新策略 11：60日布林帶寬百分位≤35%、5日均量≤20日均量0.8x、站穩20MA、距60日高≤8%、5日均額≥1億、通過V9.57流動性。'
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
    note: '新策略 12：20日超額報酬RS≥10%、量縮（中位量比≤0.75x或20日均量比≤0.85x）、守住5MA、當日漲跌-2.5%～+2.5%、5日均額≥1億、通過V9.57流動性。'
  };

  // Compute 5-day performance for strategies 1-6 from data/web-strategy-ranks/YYYY-MM-DD/strategy-N.json
  const rankTrades = {1: [], 2: [], 3: [], 4: [], 5: [], 6: []};
  let dateDirs = [];
  try {
    dateDirs = (await readdir(resolve(root, 'data/web-strategy-ranks'))).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  } catch {}
  for (const d of dateDirs) {
    for (let n = 1; n <= 6; n++) {
      let obj;
      try { obj = JSON.parse(await readFile(resolve(root, 'data/web-strategy-ranks', d, 'strategy-' + n + '.json'), 'utf8')); }
      catch { continue; }
      const list = Array.isArray(obj.top8) && obj.top8.length ? obj.top8 : (Array.isArray(obj.rows) ? obj.rows.slice(0, 8) : []);
      const seen = new Set();
      for (const item of list) {
        const code = String(item?.code || '');
        if (!code || seen.has(code)) continue;
        seen.add(code);
        const sc = stockCloses.get(code);
        if (!sc) continue;
        const idx = sc.byDate.get(d);
        if (idx === undefined || idx + 5 >= sc.bars.length) continue;
        const entry = sc.bars[idx].close;
        const fwd = sc.bars.slice(idx + 1, idx + 6);
        if (!(entry > 0)) continue;
        rankTrades[n].push({
          date: d, code,
          maxGain: ((Math.max(...fwd.map(b => b.high)) - entry) / entry) * 100,
          closeRet: ((fwd[4].close - entry) / entry) * 100,
          mae: ((Math.min(...fwd.map(b => b.low)) - entry) / entry) * 100
        });
      }
    }
  }

  const perfBoard = {
    schema: PERF_SCHEMA,
    asOf: date,
    marketSha256: market.contentSha256,
    window: '近 20 交易日（滿 5 個後續交易日樣本）',
    strategies: [
      {id: 'squeeze11', name: '11｜布林極致壓縮蓄勢', source: 'replay', ...summarizeOutcomes(replaySqueeze)},
      {id: 'flag12', name: '12｜高檔縮量旗形接力', source: 'replay', ...summarizeOutcomes(replayFlag)},
      {id: 'momentum1', name: '1｜主升段', source: 'archive', ...summarizeOutcomes(rankTrades[1])},
      {id: 'daytrade2', name: '2｜隔日做多現股當沖', source: 'archive', ...summarizeOutcomes(rankTrades[2])},
      {id: 'strong3', name: '3｜強勢飆股', source: 'archive', ...summarizeOutcomes(rankTrades[3])},
      {id: 'mainforce4', name: '4｜主力生命線成本', source: 'archive', ...summarizeOutcomes(rankTrades[4])},
      {id: 'lowbase5', name: '5｜帶量突破20日均線', source: 'archive', ...summarizeOutcomes(rankTrades[5])},
      {id: 'macd6', name: '6｜強化 MACD+', source: 'archive', ...summarizeOutcomes(rankTrades[6])}
    ],
    note: '以封存日收盤價進場、統計其後 5 個完整交易日表現；未計手續費與證交稅，僅供策略健檢參考。'
  };

  await Promise.all([
    writeAtomic(resolve(root, 'data/bollinger-squeeze/latest.json'), squeezeBoard),
    writeAtomic(resolve(root, 'data/high-flag/latest.json'), flagBoard),
    writeAtomic(resolve(root, 'data/perf-5d/latest.json'), perfBoard)
  ]);

  console.log(JSON.stringify({
    date,
    evaluated,
    squeeze11: squeezeBoard.totalQualified,
    flag12: flagBoard.totalQualified,
    perf: perfBoard.strategies.map(s => ({id: s.id, samples: s.samples, winRate: s.winRate, hit5: s.hit5PctRate}))
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await run();
