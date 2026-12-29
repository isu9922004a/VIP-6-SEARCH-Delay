import {loadPinnedCompanyReplay} from './enhanced-macd-company-replay-v1.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { setTimeout as delay } from 'node:timers/promises';
import Core from '../enhanced-macd-v923.js';
import { sourceUrl as archiveSource } from './build-official-research-history.mjs';
import { buildPostmarketBreadth, officialBreadthQuote } from './build-postmarket-breadth-v926.mjs';
import {
  SOURCES, normalizeMarketDate, extractTwseMiIndexRows, extractTpexDailyQuoteRows, normalizeQuote,
  expectedCompletedDate, taipeiMarketClock
} from './update-market-snapshot.mjs';

const markets = ['TWSE', 'TPEX'];
const comparisonCodes = new Set(['7788', '2451']);
const json = async file => JSON.parse(await fs.readFile(file, 'utf8'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = /^[a-f\d]{64}$/;
const compact = date => date.replaceAll('-', '');
const iso = raw => {
  const date = normalizeMarketDate(raw);
  return date && date.slice(0, 4) + '-' + date.slice(4, 6) + '-' + date.slice(6);
};
export function withinCollectionWindow(date, now, marketCalendar) {
  if (!Core.validDate(date) || !Number.isFinite(now?.getTime?.())) return false;
  const local = new Date(now.getTime() + 8 * 3_600_000).toISOString();
  const day = local.slice(0, 10);
  const time = local.slice(11, 16);
  const yesterday = new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
  if ((date === day && time >= '17:35') || (date === yesterday && time < '09:00')) return true;
  // A late company refresh may arrive after 09:00 on an exchange-closed day.
  // Never extend into the next trading session, or reopen an older signal day.
  const elapsed = (Date.parse(day) - Date.parse(date)) / 86_400_000;
  if (!(elapsed >= 1 && elapsed <= 4) || marketCalendar?.ready !== true ||
      marketCalendar.source !== SOURCES.twseHolidaySchedule || !Array.isArray(marketCalendar.closures)) return false;
  const clock = taipeiMarketClock(now, marketCalendar);
  const special = (marketCalendar.specialTradingDates ?? []).some(row => normalizeMarketDate(row?.date) === clock.today);
  if ((special || !clock.marketClosed) && time >= '09:00') return false;
  try { return expectedCompletedDate(marketCalendar, now) === compact(date); }
  catch { return false; }
}
const stockCode = value => String(value ?? '').trim();
const equityCode = /^[1-9]\d{3}$/;
const tdrCode = /^91\d{2}(?:\d{2})?$/;
const paths = {
  TWSE: {
    quotes: date => 'https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=' + compact(date) + '&type=ALLBUT0999&response=json',
    companies: SOURCES.twseCompanies,
    status: 'https://openapi.twse.com.tw/v1/exchangeReport/TWTAWU'
  },
  TPEX: {
    quotes: date => archiveSource('TPEX', date),
    companies: SOURCES.tpexCompanies,
    status: 'https://www.tpex.org.tw/openapi/v1/tpex_cmode'
  }
};

function indexBy(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const code = stockCode(row[key]);
    if (!code || map.has(code)) throw Error('官方清單代號缺漏或重複 ' + code);
    map.set(code, row);
  }
  return map;
}

export async function readOfficial(source, fetcher, {timeoutMs = 30_000, retainBody = false} = {}) {
  // Earlier TPEx Worker requests could loop on redirects. Preserve the
  // official origin and fail immediately on any redirect.
  const attempts = [];
  for (let attempt = 0; attempt < 3; attempt++) {
    const evidence = { source, retrievedAt: new Date().toISOString() };
    try {
      const response = await fetcher(source, {
        redirect: 'manual', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs)
      });
      evidence.status = response.status;
      evidence.contentType = response.headers.get('content-type');
      const retryAfter = response.headers.get('retry-after');
      if (!response.ok) {
        const error = Error('官方資料 HTTP ' + response.status + ' ' + source);
        error.retryable = response.status >= 500 || [408, 429].includes(response.status);
        if (retryAfter) {
          const seconds = /^\d+$/.test(retryAfter) ? Number(retryAfter) :
            (Date.parse(retryAfter) - Date.now()) / 1000;
          if (Number.isFinite(seconds)) error.retryAfterMs = Math.max(0, seconds * 1000);
        }
        throw error;
      }
      if (response.url && response.url !== source) throw Error('官方資料網址不符 ' + source);
      const bytes = Buffer.from(await response.arrayBuffer());
      evidence.sha256 = sha(bytes);
      let rows;
      try {
        rows = JSON.parse(bytes);
      } catch {
        const error = Error('官方來源回傳非 JSON ' + source);
        error.retryable = true;
        throw error;
      }
      return { rows, ...(retainBody?{body:bytes.toString('base64')}:{}), receipt: { ...evidence, retrievedAt: new Date().toISOString(),
        ...(attempts.length ? { attempts } : {}) } };
    } catch (error) {
      attempts.push({ ...evidence, error: error.message });
      const retryable = error.retryable || ['TimeoutError', 'TypeError'].includes(error.name);
      if (attempt === 2 || !retryable || error.retryAfterMs > 15_000) {
        throw Error(error.message + '｜' + JSON.stringify(attempts), { cause: error });
      }
      await delay(Math.max(800 * 2 ** attempt, error.retryAfterMs ?? 0));
    }
  }
}

// Supplemental identity/industry only. Keep missing capital and listing date
// unknown, and keep the original exchange response/receipt byte-for-byte.
export function supplementSnapshotCompanies(rows,snapshot,market) {
  if(!Array.isArray(rows)||!rows.length||snapshot?.marketCoverageReady!==true||
     !Core.validDate(snapshot.tradeDateIso)||!hash.test(snapshot.contentSha256||'')||
     !Array.isArray(snapshot.rows)||!markets.includes(market))return {rows,added:[]};
  const listed=market==='TWSE',key=listed?'公司代號':'SecuritiesCompanyCode';
  const dateKey=listed?'出表日期':'Date',dates=new Set(rows.map(row=>row[dateKey]));
  if(dates.size!==1||!Core.validDate(iso(rows[0][dateKey])))return {rows,added:[]};
  const seen=new Set(rows.map(row=>stockCode(row[key]))), added=[],extra=[];
  for(const row of snapshot.rows){
    const code=stockCode(row.code);
    if(row.market!==market||!equityCode.test(code)||tdrCode.test(code)||seen.has(code)||
       !/^\d{2}$/.test(row.industryCode||'')||typeof row.industryName!=='string'||!row.industryName.trim()||
       typeof row.name!=='string'||!row.name.trim()||iso(row.quoteDate)!==snapshot.tradeDateIso)continue;
    const proof=snapshot.sourceMeta?.industryFallbacks?.find(f=>f.market===market&&f.code===code&&f.industryCode===row.industryCode);
    const listing=Core.validDate(proof?.listingDate)&&proof.listingDate<=snapshot.tradeDateIso?proof.listingDate:null;
    const source={code,market,industryCode:row.industryCode,industryName:row.industryName,
      snapshotDate:snapshot.tradeDateIso,snapshotSha256:snapshot.contentSha256};
    added.push(source);seen.add(code);
    extra.push(listed?{公司代號:code,公司簡稱:row.name,產業別:row.industryCode,出表日期:rows[0][dateKey],
      上市日期:listing,實收資本額:null,snapshotIndustryFallback:source}:
      {SecuritiesCompanyCode:code,CompanyAbbreviation:row.name,SecuritiesIndustryCode:row.industryCode,
        Date:rows[0][dateKey],DateOfListing:listing,'Paidin.Capital.NTDollars':null,snapshotIndustryFallback:source});
  }
  return {rows:[...rows,...extra],added};
}

function parseCompanies(rows, market, sessions) {
  if (!Array.isArray(rows) || rows.length < (market === 'TWSE' ? 800 : 600)) throw Error('官方公司清單筆數不足');
  const listed = market === 'TWSE';
  const companyMap = indexBy(rows, listed ? '公司代號' : 'SecuritiesCompanyCode');
  const reportDates = new Set(rows.map(row => iso(listed ? row.出表日期 : row.Date)));
  const reportDate = [...reportDates][0];
  if (reportDates.size !== 1 || !Core.validDate(reportDate) || reportDate < sessions.at(-2) || reportDate > sessions.at(-1)) {
    throw Error('官方公司出表日期不在訊號日或上一交易日至訊號日之間');
  }
  const companies = new Map();
  for (const [code, row] of companyMap) {
    const name = (listed ? row.公司簡稱 : row.CompanyAbbreviation)?.trim();
    const listingDate = iso(listed ? row.上市日期 : row.DateOfListing);
    // TWSE lists TDRs in the same file. Its official DR-marked issue name and
    // 91-series identifier are both required for this product classification.
    const product = listed && tdrCode.test(code) && /[-－]DR$/i.test(name) ? 'OTHER' :
      equityCode.test(code) && !tdrCode.test(code) ? 'COMMON' : 'UNKNOWN';
    companies.set(code, {
      code, name, market, product, companyDate: reportDate, listingDate,
      capital: Core.wholeNumber(listed ? row.實收資本額 : row['Paidin.Capital.NTDollars']),
      industry: String((listed ? row.產業別 : row.SecuritiesIndustryCode) ?? '').trim(),
      ...(row.snapshotIndustryFallback?{snapshotIndustryFallback:row.snapshotIndustryFallback}: {})
    });
  }
  return { companies, reportDate };
}

function parseHalts(rows, market, date, retrievedAt, marketCalendar, inWindow = withinCollectionWindow) {
  if (!Array.isArray(rows) || !inWindow(date, new Date(retrievedAt), marketCalendar)) throw Error('官方停牌資料時間未對齊');
  if (market === 'TPEX') {
    if (!rows.length || rows.some(row => iso(row.Date) !== date || !Object.hasOwn(row, 'SuspensionOfTrading'))) {
      throw Error('櫃買停牌資料日期或欄位缺漏');
    }
    return new Set(rows.filter(row => /^Y$/i.test(String(row.SuspensionOfTrading).normalize('NFKC').trim()))
      .map(row => stockCode(row.SecuritiesCompanyCode)));
  }
  return new Set(rows.filter(row => {
    const start = iso(row.TradingHaltDate);
    const end = iso(row.TradingResumptionDate);
    return Core.validDate(start) && start <= date && (!end || end > date) &&
      (start < date || /^\d{6}$/.test(row.TradingHaltTime) && row.TradingHaltTime <= '090000');
  }).map(row => stockCode(row.Code)));
}

function parseQuotes(payload, market, date) {
  const listed = market === 'TWSE';
  const rows = (listed ? extractTwseMiIndexRows : extractTpexDailyQuoteRows)(payload, compact(date));
  if (rows.length < (listed ? 800 : 600) || rows.some(row => !Object.hasOwn(row, '成交股數'))) {
    throw Error('收盤行情日期、筆數或成交股數欄位未對齊');
  }
  return indexBy(rows, listed ? '證券代號' : '代號');
}

export async function readHistory(root, sessions, errors) {
  const histories = { TWSE: new Map(), TPEX: new Map() };
  await Promise.all(markets.flatMap(market => sessions.map(async date => {
    try {
      const file = await fs.readFile(path.join(root, 'data/research/days', market + '-' + date + '.json.gz'));
      const day = JSON.parse(gunzipSync(file));
      if (day.schema !== 'OFFICIAL_MARKET_DAY_V1' || day.market !== market || day.date !== date ||
          day.source !== archiveSource(market, date) || !hash.test(day.sourceSha256) ||
          day.volumeUnit !== 'shares' || !Array.isArray(day.rows) ||
          day.rows.length < (market === 'TWSE' ? 800 : 600) ||
          day.rows.some(row => !Core.validBar(row, date))) throw Error('歷史官方日 K 交易日、單位或來源未通過核對');
      histories[market].set(date, { rows: indexBy(day.rows, 'code'), source: day.source, date, sha256: day.sourceSha256 });
    } catch (error) {
      errors.push(market + ' ' + date + ' 歷史日 K：' + (error.code ?? error.message));
    }
  })));
  return histories;
}

export function parseTwseStockMonth(payload, code, date) {
  const month = date.slice(0, 7);
  const title = String(payload?.title ?? '').trim().split(/\s+/);
  const valueDate = iso(payload?.date);
  if (payload?.stat !== 'OK' || title[1] !== code || valueDate?.slice(0, 7) !== month ||
      !Array.isArray(payload.fields) || !Array.isArray(payload.data) || !payload.data.length ||
      !['日期', '成交股數', '開盤價', '最高價', '最低價', '收盤價'].every(field => payload.fields.includes(field))) {
    throw Error('證交所個股月報的股票代號、月份或欄位未核對');
  }
  const rows = payload.data.map(values => {
    if (!Array.isArray(values) || values.length !== payload.fields.length) throw Error('證交所個股月報欄位長度不符');
    const row = Object.fromEntries(payload.fields.map((field, i) => [field, values[i]]));
    const day = iso(row.日期);
    if (!Core.validDate(day) || day.slice(0, 7) !== month) throw Error('證交所個股月報含錯誤交易日');
    return { ...row, day, 證券代號: code };
  });
  return indexBy(rows, 'day');
}

async function reconcileMissingHistory(stocks, sessions, histories, fetcher) {
  const reports = new Map();
  const receipts = [];
  const pending = { TWSE: Promise.resolve(), TPEX: Promise.resolve() };
  const read = (market, date) => {
    const key = market + ':' + date;
    if (!reports.has(key)) {
      const request = pending[market].then(async () => {
        const sources = new Set([archiveSource(market, date), paths[market].quotes(date)]);
        const errors = [];
        for (const source of sources) {
          try {
            // The official TPEx history response may stream slowly after sending
            // headers. Give only this bounded recovery fetch longer to finish.
            const { rows, receipt } = await readOfficial(source, fetcher, {timeoutMs: market === 'TPEX' ? 55_000 : 30_000});
            const quotes = parseQuotes(rows, market, date);
            if ([...histories[market].get(date).rows.keys()].some(code => !quotes.has(code))) {
              throw Error('指定日官方行情未涵蓋已核對的歷史代號');
            }
            receipts.push({ ...receipt, market, date, ...(errors.length ? { fallbackErrors: errors } : {}) });
            return quotes;
          } catch (error) {
            errors.push(error.message);
          }
        }
        throw Error(errors.join('／'));
      });
      reports.set(key, request);
      pending[market] = request.catch(() => {});
    }
    return reports.get(key);
  };

  const readStockMonth = (stock, date) => {
    const month = date.slice(0, 7);
    const key = stock.market + ':' + stock.code + ':' + month;
    if (!reports.has(key)) {
      const request = pending.TWSE.then(async () => {
        const errors = [];
        for (const endpoint of ['https://www.twse.com.tw/exchangeReport/STOCK_DAY',
          'https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY']) {
          const source = endpoint + '?response=json&date=' + compact(month) + '01&stockNo=' + stock.code;
          try {
            const { rows, receipt } = await readOfficial(source, fetcher);
            const quotes = parseTwseStockMonth(rows, stock.code, date);
            const overlap = sessions.filter(day => day < sessions.at(-1) && day.startsWith(month) &&
              histories.TWSE.get(day)?.rows.has(stock.code));
            if (!overlap.length || overlap.some(day => {
              const raw = quotes.get(day);
              const bar = raw && normalizeQuote(raw, 'TWSE', compact(day), new Map());
              const archived = histories.TWSE.get(day).rows.get(stock.code);
              return !bar || ['open', 'high', 'low', 'close', 'volume'].some(field => bar[field] !== archived[field]);
            })) throw Error('證交所個股月報與指定日歷史行情不符');
            receipts.push({ ...receipt, market: 'TWSE', month, code: stock.code,
              ...(errors.length ? { fallbackErrors: errors } : {}) });
            return quotes;
          } catch (error) {
            errors.push(error.message);
          }
        }
        throw Error(errors.join('／'));
      });
      reports.set(key, request);
      pending.TWSE = request.catch(() => {});
    }
    return reports.get(key);
  };

  async function recover(stock, date) {
    if (!histories[stock.market].has(date)) throw Error('指定日官方行情檔案未核對');
    let raw;
    try {
      raw = (await read(stock.market, date)).get(stock.code);
    } catch (error) {
      if (stock.market !== 'TWSE') throw error;
      try {
        const monthly = await readStockMonth(stock, date);
        raw = monthly.get(date);
        if (!raw) throw Error('證交所個股月報缺少指定日期');
      } catch (monthlyError) {
        throw Error(error.message + '／' + monthlyError.message);
      }
    }
    const volume = Core.shares(raw?.成交股數, 'shares');
    const normalized = raw && normalizeQuote(raw, stock.market, compact(date), new Map());
    const bar = normalized && volume !== null ? { ...normalized, date, volume } : null;
    if (Core.validBar(bar, date) && bar.volume > 0) {
      const recovered = { date, open: bar.open, high: bar.high, low: bar.low, close: bar.close, volume };
      stock.bars[sessions.indexOf(date)] = recovered;
      (stock.historyRecovered ??= []).push(recovered);
    } else {
      const fields = stock.market === 'TWSE' ? ['開盤價', '最高價', '最低價', '收盤價'] : ['開盤', '最高', '最低', '收盤'];
      const noPrices = raw && fields.every(field => /^-+$/.test(String(raw[field] ?? '').trim()));
      if (raw && (volume === null || (!noPrices && volume !== 0))) throw Error('指定日股數或開高低收欄位不完整');
      const type = !raw ? 'OFFICIAL_ABSENT' : noPrices ? 'OFFICIAL_NO_OHLC' : 'OFFICIAL_ZERO_VOLUME';
      (stock.historyGaps ??= []).push({ date, volume, type, officialReceiptVerified: true });
    }
  }

  await Promise.all(stocks.map(async stock => {
    const options = { inspectRejected: comparisonCodes.has(stock.code) };
    let row = Core.evaluate(stock, sessions, options);
    if (!row.missingHistoryDate) return;
    const failures = new Map();
    const dates = sessions.slice(-Core.WINDOW, -2).filter(date => {
      if (stock.listingDate && date < stock.listingDate) return false;
      const bar = histories[stock.market].get(date)?.rows.get(stock.code);
      return !Core.validBar(bar, date) || bar.volume === 0;
    }).reverse();
    const attempted = new Set();
    const attempt = async date => {
      if (attempted.has(date)) return;
      attempted.add(date);
      try {
        await recover(stock, date);
      } catch (error) {
        failures.set(date, error.message);
      }
    };
    for (const date of dates) await attempt(date);
    row = Core.evaluate(stock, sessions, options);
    while (row.missingHistoryDate && !attempted.has(row.missingHistoryDate)) {
      await attempt(row.missingHistoryDate);
      row = Core.evaluate(stock, sessions, options);
    }
    const failure = failures.get(row.missingHistoryDate);
    if (failure) stock.historyError = row.missingHistoryDate + '：' + failure;
  }));
  return receipts.sort((a, b) => (a.date ?? a.month).localeCompare(b.date ?? b.month) ||
    a.market.localeCompare(b.market) || a.source.localeCompare(b.source));
}

// The ordinary halt feed does not cover every corporate-action suspension.
export function reviewedSuspension(notices,{market,code,date,officialQuote,archivedBar}){
  if(officialQuote!=null||archivedBar!=null||!Core.validDate(date))return null;
  const rows=notices.filter(row=>
    row.market===market&&row.code===code&&/^[1-9]\d{3}$/.test(code)&&
    row.market==='TWSE'&&(
      (row.source==='https://www.twse.com.tw/IIH2/zh/announce/'&&
        /^臺證[\p{Script=Han}]+字第\d+號$/u.test(row.notice||''))||
      (row.source==='https://mops.twse.com.tw/mops/#/web/t05st01'&&
        row.notice===`公開資訊觀測站｜${code}｜${row.announced}`&&
        row.reason==='減資換發股票停止買賣'&&
        /^https:\/\/[a-z0-9.-]+\//i.test(row.transcript||''))
    )&&
    [row.announced,row.start,row.resume].every(Core.validDate)&&
    row.announced<row.start&&row.start<=date&&date<row.resume);
  return rows.length===1?rows[0]:null;
}

// A stale official company roster may still list a security whose termination
// has already taken effect or whose official pre-delisting suspension has
// begun. Never infer either status from a missing quote alone.
export function reviewedDelisting(notices,{market,code,date,officialQuote,archivedBar,snapshotHasQuote,company}){
  if(officialQuote!=null||archivedBar!=null||snapshotHasQuote!==false||!Core.validDate(date)||
     !Core.validDate(company?.listingDate))return null;
  const rows=notices.filter(row=>row.kind==='DELISTED'&&row.market==='TWSE'&&row.market===market&&row.code===code&&
    row.companyName===company.name&&/^[1-9]\d{3}$/.test(code)&&
    /^https:\/\/www\.twse\.com\.tw\/zh\/announcement\/announcement\/detail\.html\?[a-fA-F0-9]+=$/.test(row.source||'')&&
    /^臺證[\p{Script=Han}]+字第\d+號$/u.test(row.notice||'')&&row.reason==='終止上市'&&
    Core.validDate(row.announced)&&Core.validDate(row.effective)&&row.announced<row.effective&&
    company.listingDate<row.effective&&
    (row.suspendStart===undefined
      ? row.effective<=date
      : Core.validDate(row.suspendStart)&&row.announced<row.suspendStart&&
        company.listingDate<row.suspendStart&&row.suspendStart<row.effective&&row.suspendStart<=date));
  return rows.length===1?rows[0]:null;
}

export function validateCompanyPointInTime(archive,{date,snapshot=null,marketCalendar=null}={}) {
  if(!Core.validDate(date)||archive?.schema!=='MACD_COMPANY_POINT_IN_TIME_V1'||archive.date!==date||
     !Array.isArray(archive.feeds)||archive.feeds.length!==markets.length||
     (snapshot&&(snapshot.tradeDateIso!==date||snapshot.marketCoverageReady!==true||
       !hash.test(snapshot.contentSha256||'')||!Array.isArray(snapshot.rows)||!snapshot.rows.length))){
    throw Error('公司點時封存交易日或快照無效');
  }
  const result={};
  for(const market of markets){
    const entries=archive.feeds.filter(feed=>feed?.market===market);
    const {body,receipt}=entries[0]??{};
    const captured=new Date(receipt?.retrievedAt);
    if(entries.length!==1||receipt?.source!==paths[market].companies||receipt.status!==200||
       typeof receipt.sha256!=='string'||!hash.test(receipt.sha256)||
       !Number.isFinite(captured.getTime())||new Date(captured.getTime()+8*3_600_000).toISOString().slice(0,10)!==date||
       !withinCollectionWindow(date,captured,marketCalendar)||
       typeof body!=='string'||!body.length||body.length>5_000_000){
      throw Error('公司點時封存來源收據無效 '+market);
    }
    const bytes=Buffer.from(body,'base64');
    if(sha(bytes)!==receipt.sha256)throw Error('公司點時封存官方回應指紋不符 '+market);
    const verified=parseCompanies(JSON.parse(bytes),market,[date,date]);
    for(const [code,row] of verified.companies){
      if(!/^[0-9]{4,6}$/.test(code)||!row.name||row.companyDate!==date||!Core.validDate(row.listingDate)||
         !Number.isSafeInteger(row.capital)||row.capital<0)throw Error('公司點時封存欄位無效 '+market+' '+code);
    }
    result[market]={...verified,receipt:{...receipt,market,dataset:'companies',date,
      replay:{type:'same-session-official-body',reportDate:date,bodySha256:receipt.sha256}}};
  }
  if(snapshot){
    const seen=new Set();
    for(const row of snapshot.rows){
      const code=String(row?.code??''),key=row?.market+':'+code;
      const company=result[row?.market]?.companies.get(code);
      if(seen.has(key)||!company||company.listingDate>date)throw Error('公司點時封存缺同日涵蓋 '+key);
      seen.add(key);
    }
  }
  return result;
}

function makeCompanyPointInTime(date,feeds,snapshot=null){
  const archive={schema:'MACD_COMPANY_POINT_IN_TIME_V1',date,
    feeds:markets.map(market=>({market,body:feeds[market]?.companies?.body,receipt:feeds[market]?.companies?.receipt}))};
  validateCompanyPointInTime(archive,{date,snapshot,marketCalendar:snapshot?.marketCalendar});
  return archive;
}

export async function captureCompanyPointInTime(root, target, fetcher=fetch, now=new Date()){
  const snapshot=await json(path.join(root,'data/market/latest.json'));
  const calendar=snapshot.marketCalendar;
  const day=taipeiMarketClock(now,calendar).today;
  if(calendar?.ready!==true||calendar.source!==SOURCES.twseHolidaySchedule||
     expectedCompletedDate(calendar,now)!==day||!withinCollectionWindow(iso(day),now,calendar))return false;
  const date=iso(day);
  const feeds=Object.fromEntries(await Promise.all(markets.map(async market=>[
    market,{companies:await readOfficial(paths[market].companies,fetcher,{retainBody:true})}
  ])));
  // A market snapshot may still be catching up. Validate its complete
  // universe when available now, and always require it during replay.
  const canon=snapshot.tradeDateIso===date&&snapshot.marketCoverageReady===true?snapshot:null;
  await writeAtomic(target,makeCompanyPointInTime(date,feeds,canon));
  return true;
}

// Breadth uses the three same-session receipts per exchange and 21 sessions
// for the range statistics. It has no dependency on the MACD warm-up period.
export function breadthWindow(date,now) {
  return Core.validDate(date) && +now >= Date.parse(date+'T15:00:00+08:00') &&
    +now <= Date.parse(date+'T23:59:59.999+08:00');
}

export async function collect(root, fetcher = fetch, now = new Date(), {
  breadthOnly=false,captureBreadth=false,companyReplayZip=null,companyCacheRead=null,companyCacheWrite=null
} = {}) {
  const [calendar, snapshot, suspensionEvidence] = await Promise.all([
    json(path.join(root, 'data/market/research-calendar.json')),
    json(path.join(root, 'data/market/latest.json')),
    json(path.join(root, 'config/verified-stock-trading-suspensions.json')).catch(error=>{if(error.code==='ENOENT')return null;throw error;})
  ]);
  const date = snapshot.tradeDateIso;
  const inWindow = breadthOnly ? breadthWindow : withinCollectionWindow;
  const sessions = calendar.dates?.slice(breadthOnly ? -21 : -Core.HISTORY_SESSIONS) ?? [];
  if (!Core.validDate(date) || snapshot.marketCoverageReady !== true || calendar.verified !== true ||
      calendar.source !== 'https://www.twse.com.tw/exchangeReport/FMTQIK' ||
      calendar.sourceSnapshotHash !== snapshot.contentSha256 ||
      calendar.sourceSnapshotDate !== date || sessions.at(-1) !== date ||
      !inWindow(date, now, snapshot.marketCalendar)) {
    throw Error('等候已完成且仍在盤後收集時段的上市櫃官方快照與交易日曆');
  }

  // Optional exact-signal-day company metadata recovery. Fresh quotes, halts
  // and canonical OHLCV still take their original evidence paths.
  let replay = companyReplayZip ? loadPinnedCompanyReplay(companyReplayZip,{date,snapshot}) : null;
  const errors = [];
  const receipts = [];
  const feeds = {};
  const historyPromise = readHistory(root, sessions, errors);
  await Promise.all(markets.flatMap(market => Object.entries(paths[market]).map(async ([key, source]) => {
    try {
      feeds[market] ??= {};
      if(key==='companies'&&replay){
        const verified=replay[market];
        feeds[market].companies={receipt:verified.receipt,verified};
        receipts.push(verified.receipt);
        return;
      }
      feeds[market][key] = await readOfficial(typeof source === 'function' ? source(date) : source, fetcher,{retainBody:key==='companies'&&(!!companyCacheRead||!!companyCacheWrite)});
      if (market === 'TWSE' && key === 'companies' && SOURCES.twsePublicCompanies) {
        try {
          const pub = await readOfficial(SOURCES.twsePublicCompanies, fetcher);
          const snapshotCodes = new Set(snapshot.rows.filter(r => r.market === 'TWSE').map(r => String(r.code)));
          const seen = new Set((feeds[market][key].rows || []).map(r => String(r?.公司代號 || '').trim()).filter(Boolean));
          const extra = (pub.rows || []).filter(r => {
            const code = String(r?.公司代號 || '').trim();
            return code && snapshotCodes.has(code) && !seen.has(code);
          });
          if (extra.length) feeds[market][key].rows = [...feeds[market][key].rows, ...extra];
        } catch (_) {}
      }
      if(key==='companies'){
        const supplemented=supplementSnapshotCompanies(feeds[market][key].rows,snapshot,market);
        feeds[market][key].rows=supplemented.rows;
        if(supplemented.added.length)feeds[market][key].receipt={...feeds[market][key].receipt,
          snapshotIndustryFallbacks:supplemented.added};
      }
      receipts.push({ market, dataset: key, ...feeds[market][key].receipt });
    } catch (error) {
      errors.push(market + ' ' + key + '：' + error.message);
    }
  })));
  if(!replay&&(companyCacheRead||companyCacheWrite)){
    let fresh=false;
    try {
      const archive=makeCompanyPointInTime(date,feeds,snapshot);
      fresh=true;
      if(companyCacheWrite)await writeAtomic(companyCacheWrite,archive);
    } catch(error){
      console.warn('未保存即時公司點時封存：'+error.message);
    }
    if(!fresh&&companyCacheRead){
      try {
        replay=validateCompanyPointInTime(await json(companyCacheRead),{date,snapshot,marketCalendar:snapshot.marketCalendar});
        for(const market of markets){
          const verified=replay[market];
          feeds[market].companies={receipt:verified.receipt,verified};
          for(let i=receipts.length-1;i>=0;i--)if(receipts[i].market===market&&receipts[i].dataset==='companies')receipts.splice(i,1);
          receipts.push(verified.receipt);
          const prefix=market+' companies：';
          for(let i=errors.length-1;i>=0;i--)if(errors[i].startsWith(prefix))errors.splice(i,1);
        }
      } catch(error){console.warn('未使用公司點時回補：'+error.message);}
    }
  }
  const histories = await historyPromise;
  const universe = [];
  const volumeRevisions = [];
  const suspensionNoticesUsed = [];
  const quoteIdentities=new Set(snapshot.rows.map(q=>q.market+':'+q.code));
  const reviewed = suspensionEvidence?.schema==='VERIFIED_STOCK_TRADING_SUSPENSIONS_V1'&&Array.isArray(suspensionEvidence.notices)?suspensionEvidence.notices:[];
  const quoteStates = (breadthOnly || captureBreadth) ? new Map() : null;
  for (const market of markets) {
    try {
      const { quotes, companies: companyFeed, status } = feeds[market];
      if (!quotes || !companyFeed || !status) continue;
      if ([quotes, companyFeed, status].some(feed => !inWindow(date, new Date(feed.receipt.retrievedAt), snapshot.marketCalendar))) {
        throw Error('官方資料未於訊號日取得');
      }
      const { companies, reportDate } = companyFeed.verified ?? parseCompanies(companyFeed.rows, market, sessions);
      const quoteMap = parseQuotes(quotes.rows, market, date);
      if(replay){
        for(const expected of snapshot.rows.filter(row=>row.market===market)){
          const raw=quoteMap.get(String(expected.code));
          const actual=raw&&normalizeQuote(raw,market,compact(date),new Map());
          const volume=Core.shares(raw?.成交股數,'shares');
          if(!actual||volume!==expected.volume||
             !['open','high','low','close'].every(key=>actual[key]===expected[key])){
            throw Error('公司回補後官方行情與當前快照不符 '+expected.code);
          }
        }
      }
      const halted = parseHalts(status.rows, market, date, status.receipt.retrievedAt, snapshot.marketCalendar, inWindow);
      receipts.find(receipt => receipt.market === market && receipt.dataset === 'companies').date = reportDate;
      receipts.find(receipt => receipt.market === market && receipt.dataset === 'quotes').date = date;
      receipts.find(receipt => receipt.market === market && receipt.dataset === 'status').date = date;
      const listed = market === 'TWSE';
      const keys = [...new Set([...companies.keys(), ...quoteMap.keys()].filter(code => equityCode.test(code) || companies.has(code)))].sort();
      // The exchanges can revise the session volume after the archived daily download.
      // Confirm a volume-only revision with a fresh dated exchange receipt before using it.
      let reread;
      for (const code of keys) {
        const raw = quoteMap.get(code);
        const company = companies.get(code);
        if (company?.listingDate > date && !raw) continue;
        const quoteName = listed ? raw?.證券名稱 : raw?.名稱;
        const stock = company ?? { code, market, name: quoteName || code, product: 'UNKNOWN' };
        const volume = Core.shares(raw?.成交股數, 'shares');
        const final = raw && normalizeQuote(raw, market, compact(date), new Map());
        const latest = final && volume !== null ? { ...final, date, volume } : null;
        const sameDay = histories[market].get(date)?.rows.get(code);
        const bars = sessions.map(session => histories[market].get(session)?.rows.get(code) ?? null);
        if (latest && sameDay && ['open', 'high', 'low', 'close', 'volume'].every(key => latest[key] === sameDay[key])) {
          bars[bars.length - 1] = latest;
        } else {
          bars[bars.length - 1] = null;
        }
        if (!bars.at(-1) && Core.validBar(latest,date) && Core.validBar(sameDay,date) &&
            ['open','high','low','close'].every(field=>latest[field]===sameDay[field]) &&
            latest.volume!==sameDay.volume) {
          if (!reread) {
            const checked=await readOfficial(archiveSource(market,date),fetcher);
            reread=parseQuotes(checked.rows,market,date);
            volumeRevisions.push({...checked.receipt,market,date,dataset:'volume-revision',revisions:[]});
          }
          const rawCheck=reread.get(code);
          const checked=rawCheck && normalizeQuote(rawCheck,market,compact(date),new Map());
          if (checked && ['open','high','low','close','volume'].every(field=>checked[field]===latest[field])) {
            bars[bars.length-1]=latest;
            volumeRevisions.at(-1).revisions.push({code,archivedVolume:sameDay.volume,confirmedVolume:latest.volume,
              archivedSourceSha256:histories[market].get(date).sha256});
          }
        }
        const notice=reviewedSuspension(reviewed,{market,code,date,officialQuote:raw,archivedBar:sameDay})||reviewedDelisting(reviewed,{market,code,date,officialQuote:raw,archivedBar:sameDay,snapshotHasQuote:quoteIdentities.has(market+':'+code),company});
        if (notice) suspensionNoticesUsed.push(notice);
        const suspended=halted.has(code) || volume === 0 || !!notice;
        const firstSessionVerified = company?.product === 'COMMON' && company.companyDate === date &&
          company.listingDate === date && typeof quoteName === 'string' &&
          company.name === quoteName.trim() && Core.validBar(bars.at(-1), date) && bars.at(-1).volume > 0 &&
          bars.slice(0, -1).every(bar => bar === null);
        universe.push({ ...stock, name: stock.name || quoteName || code, suspended, quoteVolume: volume, bars,
          ...(firstSessionVerified ? { firstSessionVerified: true } : {}) });
        if (quoteStates) quoteStates.set(`${market}:${code}`,{...officialBreadthQuote(market,raw),halted:halted.has(code)||!!notice});
      }
    } catch (error) {
      errors.push(market + '：' + error.message);
    }
  }
  // Reconcile the union of official company and quote rows with the existing
  // all-market snapshot. Keep additional companies, including suspended issues.
  const keys = new Set(universe.map(row => row.market + ':' + row.code));
  for (const market of markets) {
    const missing = snapshot.rows.filter(row => row.market === market && !keys.has(row.market + ':' + row.code));
    if (missing.length) {
      errors.push(market + ' 市場快照有 ' + missing.length + ' 檔代號未涵蓋：' +
        missing.slice(0, 10).map(row => row.code).join('、'));
    }
  }
  if (breadthOnly) {
    if (errors.length) throw Error(errors.join('、'));
    const breadth = buildPostmarketBreadth({date,snapshotHash:snapshot.contentSha256,sessions,receipts,universe,quoteStates});
    if (!breadth?.markets.TWSE || !breadth?.markets.TPEX) throw Error('上市或上櫃普通股身分或來源未核對');
    return {breadth,volumeRevisions,suspensionNoticesUsed};
  }
  const recoverySources = await reconcileMissingHistory(universe, sessions, histories, fetcher);
  const result = Core.scan(universe, sessions, errors.sort());
  const diagnostics = new Map(universe.filter(stock => stock.historyError).map(stock => [stock.market + ':' + stock.code, stock.historyError]));
  for (const row of result.incomplete) {
    const detail = diagnostics.get(row.market + ':' + row.code);
    if (detail) row.reason += '｜' + detail;
  }
  // Preserve independently auditable gate outcomes for known comparison cases.
  // A missing/invalid MACD history must never be presented as a failed signal.
  const comparison = result.rows.filter(row => comparisonCodes.has(row.code)).map(row => {
    const stock = universe.find(item => item.market === row.market && item.code === row.code);
    const audit = Core.evaluate(stock, sessions, { inspectRejected: true });
    const gates = audit.gates ?? row.gates ?? {};
    const reasons = row.status === 'DATA' ? [row.reason] :
      row.status === 'EXCLUDED' || row.status === 'NO_TRADE' ? [row.reason] :
      [
        gates.capital === false ? '實收資本額不符合 0～50 億元' : null,
        gates.volume === false ? '成交量不符合 2,000～10,000 張' : null,
        gates.cross === false ? '最新完成交易日 MACD 未黃金交叉' : null,
        audit.status === 'DATA' ? stock.historyError ?? audit.reason : null
      ].filter(Boolean);
    return {
      code: row.code, name: row.name, market: row.market, date: row.date,
      status: row.status, reasons, gates,
      capital: row.capital ?? stock?.capital ?? null,
      volume: row.volume ?? stock?.quoteVolume ?? null,
      product: stock.product, industry: stock.industry, historyBars: audit.historyBars ?? null,
      macd: audit.macd ?? null, previousMacd: audit.previousMacd ?? null
    };
  });
  for (const code of comparisonCodes) {
    if (!comparison.some(row => row.code === code)) {
      comparison.push({ code, status: 'DATA', reasons: ['官方股票池未涵蓋此代號，不能判定不符合'] });
    }
  }
  result.comparison = comparison;
  result.pool = Object.fromEntries(markets.map(market => {
    const stocks = universe.filter(stock => stock.market === market);
    return [market, { total: stocks.length, common: stocks.filter(stock => stock.product === 'COMMON').length }];
  }));
  // Preserve measured funnel counters even when per-stock rows are stripped
  // from the compact public result. Source availability and rules are unchanged.
  if (result.complete) {
    const basic = result.rows.filter(row => row.gates?.volume === true && row.gates?.capital === true);
    const reasons = Object.create(null);
    for (const row of result.rows) {
      if (row.qualifiesA) continue;
      const reason = row.reason || (row.gates?.cross === false ? 'MACD 未黃金交叉' : null);
      if (reason) reasons[reason] = (reasons[reason] || 0) + 1;
    }
    result.funnelStats = {
      universe: Object.values(result.pool).reduce((count, item) => count + item.common, 0),
      initial: basic.length, deep: basic.filter(row => typeof row.gates?.cross === 'boolean').length,
      qualified: result.qualified.length, reasons
    };
  }
  const historySources = markets.flatMap(market => [...histories[market].values()].map(({ rows, ...receipt }) => ({ ...receipt, market })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.market.localeCompare(b.market));
  const generatedAt = new Date().toISOString();
  const artifact = {
    schema: 'ENHANCED_MACD_SCAN_V2', version: Core.VERSION, generatedAt, date,
    snapshotHash: snapshot.contentSha256, calendarSource: calendar.source, sessions,
    priceBasis: 'UNADJUSTED_OFFICIAL_OHLC', volumeUnit: 'shares', capitalUnit: 'NTD',
    sources: receipts.sort((a, b) => a.market.localeCompare(b.market) || a.dataset.localeCompare(b.dataset)),
    historySources, recoverySources, volumeRevisions, ...(suspensionNoticesUsed.length?{suspensionNoticesUsed}:{}), result
  };
  const breadth = quoteStates && result.complete ? buildPostmarketBreadth({date,snapshotHash:snapshot.contentSha256,
    sessions,receipts,universe,quoteStates}) : null;
  return { artifact, universe, breadth };
}

async function writeAtomic(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = file + '.' + process.pid + '.tmp';
  await fs.writeFile(temp, JSON.stringify(data) + '\n');
  await fs.rename(temp, file);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [target = 'data/enhanced-macd/latest.json', archive, breadthTarget] = process.argv.slice(2);
  try {
    const { artifact, universe, breadth } = await collect(process.cwd(),fetch,new Date(),{captureBreadth:!!breadthTarget,companyReplayZip:process.env.MACD_COMPANY_REPLAY_ZIP||null,companyCacheRead:process.env.MACD_COMPANY_CACHE_READ||null,companyCacheWrite:process.env.MACD_COMPANY_CACHE_WRITE||null});
    const { result } = artifact;
    const productionTarget = path.resolve(target) === path.resolve('data/enhanced-macd/latest.json');
    if (result.complete || !productionTarget) {
      await writeAtomic(target, { ...artifact, result: { ...result, rows: undefined } });
    }
    if (archive) await writeAtomic(archive, { ...artifact, universe: universe.map(({ bars, ...stock }) => stock) });
    if (breadth) await writeAtomic(breadthTarget,breadth);
    console.log(JSON.stringify({
      date: artifact.date, complete: result.complete, universe: result.total,
      qualified: result.qualified.length, incomplete: result.incomplete, errors: result.errors
    }));
    if (!result.complete) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}