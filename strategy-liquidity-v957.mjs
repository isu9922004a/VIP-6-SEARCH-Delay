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
