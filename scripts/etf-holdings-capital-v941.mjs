// The issuer uses the next creation/redemption date as the query key. The
// portfolio tab separately publishes full fund holdings valued at pcf.date2;
// never read the per-creation basket from its cash/substitution fields.
const funds = {
  '00982A': {id:'399', name:'群益台灣精選強棒主動式ETF基金'},
  '00992A': {id:'500', name:'群益台灣科技創新主動式ETF基金'}
};
const iso = /^\d{4}-\d{2}-\d{2}$/;
const endpoint = 'https://www.capitalfund.com.tw/CFWeb/api/etf/buyback';
const rowReportDate = value => /^\d{4}\/\d{1,2}\/\d{1,2} [上下]午 \d{1,2}:\d{2}:\d{2}$/.test(value)
  ? value.split(' ')[0].split('/').map(n => n.padStart(2, '0')).join('-')
  : null;

export function parseCapitalHoldings(response, {code, date, nextDate, quotes}) {
  const fund = funds[code], pcf = response?.data?.pcf, stocks = response?.data?.stocks;
  if (!Object.hasOwn(funds, code) || !iso.test(date) || !iso.test(nextDate) || date >= nextDate ||
      response?.code !== 200 || pcf?.fundName !== fund.name || pcf.date2 !== date || pcf.date1 !== nextDate ||
      pcf.dollar !== 'TWD' || !Number.isSafeInteger(pcf.totUnit) || pcf.totUnit <= 0 ||
      !Number.isFinite(pcf.nav) || pcf.nav <= 0 || !Array.isArray(stocks) || !stocks.length) {
    throw Error('群益基金、持股日期或基金資產未核驗');
  }
  const stockWeight = Number(pcf.totStock);
  const reportedWeight = stocks.reduce((sum, row) => sum + row.weight, 0);
  if (!Number.isFinite(stockWeight) || !Number.isFinite(reportedWeight) || stockWeight <= 0 || stockWeight > 100 ||
      Math.abs(stockWeight - reportedWeight) > 0.02 + 0.0001 * stocks.length) {
    throw Error('群益持股明細與官方股票占比不符');
  }
  let matched = 0;
  const unique = new Set();
  for (const row of stocks) {
    if (rowReportDate(row.date1) !== nextDate || !/^[1-9]\d{3}$/.test(row.stocNo) ||
        typeof row.stocName !== 'string' || !row.stocName.trim() || unique.has(row.stocNo) ||
        !Number.isSafeInteger(row.share) || row.share <= 0 || !Number.isFinite(row.weight) ||
        row.weight < 0 || row.weight > 100 || Number(String(row.shareFormat).replaceAll(',', '')) !== row.share)
      throw Error('群益股票股數或資料完整性未核對');
    unique.add(row.stocNo);
    const quote = quotes?.get(row.stocNo);
    if (quote?.date !== date) continue;
    if (Math.abs(row.weight - row.share * quote.close / pcf.nav * 100) > 0.05)
      throw Error('群益持股權重與同日收盤及基金淨資產不符');
    matched++;
  }
  if (matched < Math.ceil(stocks.length * 0.9)) throw Error('無法核驗足夠的群益同日持股權重');
  return {
    code, date, basis:'actual-stock-shares',
    source: {name:'群益投信｜基金投資組合', url:'https://www.capitalfund.com.tw/etf/product/detail/' + fund.id + '/portfolio'},
    rows: stocks.map(row => ({code:row.stocNo, name:row.stocName.trim(), shares:row.share}))
  };
}

export async function fetchCapitalHoldings({code, date, nextDate, quotes, signal, fetchImpl=fetch}) {
  if (!Object.hasOwn(funds, code) || !iso.test(nextDate) || nextDate <= date)
    throw Error('未取得已核驗的群益申報交易日');
  const response = await fetchImpl(endpoint, {
    method:'POST', signal, headers:{'Content-Type':'application/json', Accept:'application/json'},
    body:JSON.stringify({fundId:funds[code].id, date:nextDate + 'T00:00:00+08:00'})
  });
  if (!response.ok) throw Error('群益投信回覆 HTTP ' + response.status);
  return parseCapitalHoldings(await response.json(), {code, date, nextDate, quotes});
}
