import {mkdir, readFile, readdir, rename, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fetchCtbcHoldings} from './etf-holdings-ctbc-v941.mjs';
import {fetchCapitalHoldings} from './etf-holdings-capital-v941.mjs';
import {fetchYuantaHoldings} from './etf-holdings-yuanta-v941.mjs';
import {fileURLToPath} from 'node:url';
import {
  buildCloseQuotes, compareFundSnapshots, HOLDINGS_SCHEMA, ISO_DATE,
  normalizeFundSnapshot, STOCK_SHARES_BASIS
} from '../etf-holdings-data-v941.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const dirs = {report: join(root, 'data/etf-holdings'), quote: join(root, 'data/market')};
const readJSON = async path => JSON.parse(await readFile(path, 'utf8'));
async function maybeJSON(path) {
  try { return await readJSON(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
async function writeJSON(path, data) {
  const temp = path + '.' + process.pid + '.tmp';
  await writeFile(temp, JSON.stringify(data, null, 2) + '\n');
  await rename(temp, path);
}

export function parseNomuraAssets(payload, code, date, quotes) {
  const {FundID, Data} = payload?.Entries ?? {};
  const stockTables = Data?.Table?.filter(table => table.TableTitle === '股票') ?? [];
  if (payload?.StatusCode !== 0 || FundID !== code || Data?.FundAsset?.NavDate?.replaceAll('/', '-') !== date ||
      Number(Data?.FundAsset?.Units) <= 0 || !Number.isFinite(Number(Data?.FundAsset?.Units)) ||
      payload.TotalPages !== -1 || stockTables.length !== 1 ||
      stockTables[0].Columns?.map(column => column.Name).join('|') !== '股票代號|股票名稱|股數|權重(%)') {
    throw new Error('野村基金、持股日期或股票股數欄位未核驗');
  }
  const value = Number(Data.FundAsset.Aum);
  const rows = stockTables[0].Rows;
  if (!Number.isFinite(value) || value <= 0 || !Array.isArray(rows) || !rows.length ||
      rows.some(row => row.length !== 4 || !/^\d+(?:\.\d{1,2})?$/.test(row[3]) || Number(row[3]) > 100)) {
    throw new Error('野村基金淨資產或持股權重未核驗');
  }
  if (quotes) {
    // Reconcile the issuer's weights to the market archive for the requested
    // date; reject an undated/latest-only stock table paired with an old NAV.
    let matched = 0;
    for (const [stock, , shares, weight] of rows) {
      const q = quotes.get(stock);
      if (q?.date !== date) continue;
      if (Math.abs(Number(weight) - Number(shares) * q.close / value * 100) > 0.05)
        throw new Error('野村持股權重與同日收盤及基金淨資產不符');
      matched++;
    }
    if (matched < Math.ceil(rows.length * 0.9)) throw new Error('無法核驗足夠的同日持股權重');
  }
  return normalizeFundSnapshot({
    code, date, basis: STOCK_SHARES_BASIS,
    source: {name: '野村投信｜基金持股股數', url: 'https://www.nomurafunds.com.tw/ETFWEB/product-description?fundNo=' + code + '&tab=Shareholding'},
    rows: rows.map(([code, name, shares]) => ({code, name, shares: /^\d+$/.test(shares) ? Number(shares) : NaN}))
  }, code, date);
}

async function fetchNomuraHoldings({code, date, signal, quotes}) {
  const response = await fetch('https://www.nomurafunds.com.tw/API/ETFAPI/api/Fund/GetFundAssets', {
    method: 'POST', signal, headers: {'Content-Type': 'application/json', Accept: 'application/json'},
    body: JSON.stringify({FundID: code, SearchDate: date})
  });
  if (!response.ok) throw new Error('野村投信回覆 HTTP ' + response.status);
  return parseNomuraAssets(await response.json(), code, date, quotes);
}

function shiftDays(date, amount) {
  const point = new Date(date + 'T00:00:00Z');
  point.setUTCDate(point.getUTCDate() + amount);
  return point.toISOString().slice(0, 10);
}

// An archive gap is not automatically a weekend/holiday. Never publish a
// comparison when a regular market date exists between the pair.
export function assertAdjacentSession(asOf, previousDate, calendar) {
  if (!ISO_DATE.test(asOf) || !ISO_DATE.test(previousDate) || calendar?.ready !== true || previousDate >= asOf ||
      previousDate < shiftDays(asOf, -30)) throw new Error('無法驗證相鄰的兩個交易日');
  const closures = new Set(calendar.closures.map(x => x.date));
  const special = new Set(calendar.specialTradingDates.map(x => x.date));
  for (let cursor = shiftDays(asOf, -1); cursor > previousDate; cursor = shiftDays(cursor, -1)) {
    const weekday = new Date(cursor + 'T00:00:00Z').getUTCDay();
    const ymd = cursor.replaceAll('-', '');
    if (special.has(ymd) || (weekday > 0 && weekday < 6 && !closures.has(ymd)))
      throw new Error('前一交易日正式封存尚未取得：' + cursor);
  }
}

function nextMarketSession(date, calendar) {
  const closures = new Set(calendar.closures.map(x => x.date));
  const special = new Set(calendar.specialTradingDates.map(x => x.date));
  for (let offset = 1; offset <= 30; offset++) {
    const next = shiftDays(date, offset);
    const weekday = new Date(next + 'T00:00:00Z').getUTCDay();
    const ymd = next.replaceAll('-', '');
    if (special.has(ymd) || (!closures.has(ymd) && weekday > 0 && weekday < 6)) return next;
  }
  throw new Error('下一申報交易日未核驗');
}

function pending(fund, reason, dates = {}) {
  return {code: fund.code, name: fund.name, category: fund.category, status: 'pending',
    ...(fund.source ? {source: fund.source} : {}), ...dates, reason, changes: []};
}
const defaultAdapters = {'nomura-fund-assets': fetchNomuraHoldings, 'yuanta-fund-weights': fetchYuantaHoldings,
  'capital-fund-portfolio': fetchCapitalHoldings, 'ctbc-fund-portfolio': fetchCtbcHoldings};

export async function refreshEtfHoldings({
  output = dirs.report, marketDirectory = dirs.quote, adapters = defaultAdapters, catalog,
  now = new Date(), logger = console
} = {}) {
  catalog ??= await readJSON(join(root, 'etf-holdings-catalog-v941.json'));
  if (catalog?.schema !== 'ETF_HOLDINGS_CATALOG_V941' || !Array.isArray(catalog.funds) || !catalog.funds.length ||
      new Set(catalog.funds.map(x => x.code)).size !== catalog.funds.length ||
      catalog.funds.some(x => !/^\d{4,6}[A-Z]?$/.test(x.code) || !x.name || !['active', 'passive'].includes(x.category))) {
    throw new Error('ETF 追蹤清單格式錯誤');
  }
  const market = await readJSON(join(marketDirectory, 'latest.json'));
  const asOf = market.tradeDateIso;
  const taipeiMaximum = now.toLocaleDateString('sv-SE', {timeZone: 'Asia/Taipei'});
  const taipeiClock = now.toLocaleTimeString('en-GB', {timeZone: 'Asia/Taipei', hour12: false});
  if (!ISO_DATE.test(asOf) || asOf > taipeiMaximum || (asOf === taipeiMaximum && taipeiClock < '13:30:00')) throw new Error('禁止使用未完成或未來日期');
  const quotes = buildCloseQuotes(market);
  const quoteArchive = join(marketDirectory, 'archive');
  const names = (await readdir(quoteArchive)).filter(x => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort();
  const previousDate = names.map(x => x.slice(0, -5)).filter(x => x < asOf).at(-1);
  assertAdjacentSession(asOf, previousDate, market.marketCalendar);
  const nextDate = nextMarketSession(asOf, market.marketCalendar);
  const previousMarket = await readJSON(join(quoteArchive, previousDate + '.json'));
  const previousQuotes = buildCloseQuotes(previousMarket);
  if (previousMarket.tradeDateIso !== previousDate || !previousQuotes.size || !quotes.size)
    throw new Error('兩日官方收盤行情尚未核驗');

  await mkdir(join(output, 'archive'), {recursive: true});
  const latestPath = join(output, 'latest.json');
  const archivePath = join(output, 'archive', asOf + '.json');
  const previousRelease = await maybeJSON(latestPath);
  if (previousRelease?.asOf > asOf) throw new Error('市場日期倒退，保留既有 ETF 日報');
  const sameDateArchive = await maybeJSON(archivePath);
  const prior = sameDateArchive ?? previousRelease;
  const verifiedSameDay = new Map(prior?.schema === HOLDINGS_SCHEMA && prior.asOf === asOf && prior.previousDate === previousDate
    ? prior.funds.filter(fund => fund.status === 'ready').map(fund => [fund.code, fund]) : []);
  const getSnapshot = async (fund, date, adapter) => {
    const folder = join(output, 'snapshots', date);
    await mkdir(folder, {recursive: true});
    const path = join(folder, fund.code + '.json');
    try {
      const snapshot = normalizeFundSnapshot(await adapter({
        code: fund.code, date, nextDate: date === asOf ? nextDate : asOf,
        quotes: date === asOf ? quotes : previousQuotes,
        signal: AbortSignal.timeout(18_000)
      }), fund.code, date);
      await writeJSON(path, snapshot);
      return snapshot;
    } catch (error) {
      logger.warn?.(fund.code, date, error.message);
      try { return normalizeFundSnapshot(await maybeJSON(path), fund.code, date); }
      catch { return null; }
    }
  };

  const funds = await Promise.all(catalog.funds.map(async fund => {
    const verified = verifiedSameDay.get(fund.code);
    const adapter = Object.hasOwn(adapters, fund.adapter) ? adapters[fund.adapter] : null;
    if (!adapter) return verified ?? pending(fund, '尚未建立可核驗的基金持股股數來源');
    const [before, after] = await Promise.all([getSnapshot(fund, previousDate, adapter), getSnapshot(fund, asOf, adapter)]);
    if (!after) return verified ?? pending(fund, '當日完整基金持股尚未取得', before ? {previousDate} : {});
    if (!before) return verified ?? pending({...fund, source: after.source}, '前一交易日完整基金持股尚未取得', {asOf});
    try { return compareFundSnapshots(fund, before, after, {quotes, asOf, previousDate}); }
    catch (error) { return verified ?? pending(fund, error.message, {asOf, previousDate}); }
  }));
  const release = {
    schema: HOLDINGS_SCHEMA, asOf, previousDate, generatedAt: now.toISOString(),
    trackedCount: funds.length, updatedCount: funds.filter(fund => fund.status === 'ready').length, funds
  };
  if (prior && Object.keys(release).every(key => key === 'generatedAt' ||
      JSON.stringify(release[key]) === JSON.stringify(prior[key]))) release.generatedAt = prior.generatedAt;
  await writeJSON(archivePath, release);
  await writeJSON(latestPath, release);
  return release;
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  refreshEtfHoldings().then(result => console.log(result.asOf, result.previousDate, result.updatedCount + '/' + result.trackedCount))
    .catch(error => { console.error(error); process.exitCode = 1; });
}
