// Exact fund-level shares only. A PCF creation basket and institutional
// aggregate cannot establish what an individual ETF held.
export const HOLDINGS_SCHEMA = 'ETF_HOLDINGS_DIFF_V941';
export const STOCK_SHARES_BASIS = 'actual-stock-shares';
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const STOCK_CODE = /^[1-9]\d{3}$/;

export function normalizeFundSnapshot(raw, code, date) {
  if (raw?.code !== code || raw?.date !== date || !ISO_DATE.test(date) ||
    raw?.basis !== STOCK_SHARES_BASIS || !raw.source?.name ||
    !/^https:\/\//.test(raw.source?.url || '') || !Array.isArray(raw.rows) || !raw.rows.length) {
    throw new Error('來源未確認為指定日期的完整基金股票持股股數');
  }
  const seen = new Set();
  const rows = raw.rows.map(({code: stock, name, shares}) => {
    if (!STOCK_CODE.test(stock) || !String(name || '').trim() ||
      !Number.isSafeInteger(shares) || shares <= 0 || seen.has(stock)) {
      throw new Error('持股來源含無法驗證的股數、代號或重複股票');
    }
    seen.add(stock);
    return {code: stock, name: String(name).trim(), shares};
  }).sort((a, b) => a.code.localeCompare(b.code));
  return {code, date, basis: STOCK_SHARES_BASIS, source: raw.source, rows};
}

export function compareFundSnapshots(fund, beforeRaw, afterRaw, {asOf, previousDate, quotes}) {
  const before = normalizeFundSnapshot(beforeRaw, fund.code, previousDate);
  const after = normalizeFundSnapshot(afterRaw, fund.code, asOf);
  if (asOf <= previousDate || before.source.name !== after.source.name ||
      before.source.url !== after.source.url) throw new Error('兩日持股資料口徑或日期不一致');
  const beforeByCode = new Map(before.rows.map(row => [row.code, row]));
  const afterByCode = new Map(after.rows.map(row => [row.code, row]));
  const changes = [];
  for (const code of new Set([...beforeByCode.keys(), ...afterByCode.keys()])) {
    const beforeShares = beforeByCode.get(code)?.shares ?? 0;
    const afterShares = afterByCode.get(code)?.shares ?? 0;
    const deltaShares = afterShares - beforeShares;
    if (!deltaShares) continue;
    const q = quotes.get(code);
    const close = q && q.date === asOf && Number.isFinite(q.close) && q.close > 0 ? q.close : null;
    const estimatedNTD = close === null ? null : Math.round(close * deltaShares * 100) / 100;
    changes.push({
      code, name: q?.name || afterByCode.get(code)?.name || beforeByCode.get(code).name,
      kind: !beforeShares ? 'new' : !afterShares ? 'exit' : deltaShares > 0 ? 'add' : 'reduce',
      beforeShares, afterShares, deltaShares, close, estimatedNTD
    });
  }
  return {code: fund.code, name: fund.name, category: fund.category, status: 'ready',
    source: after.source, asOf, previousDate, changes};
}

export function buildCloseQuotes(market) {
  if (market?.marketCoverageReady !== true || !ISO_DATE.test(market.tradeDateIso) || !Array.isArray(market.rows))
    throw new Error('未取得已核驗盤後市場行情');
  const ymd = market.tradeDateIso.replaceAll('-', '');
  return new Map(market.rows
    .filter(row => row.quoteDate === ymd && ['TWSE', 'TPEX'].includes(row.market) && STOCK_CODE.test(row.code) &&
      Number.isFinite(row.close) && row.close > 0)
    .map(row => [row.code, {date: market.tradeDateIso, close: row.close, name: row.name}]));
}
