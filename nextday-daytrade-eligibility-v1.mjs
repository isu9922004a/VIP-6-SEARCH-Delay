// Both lists are official daily universes for cash day trades. The short-first
// suspension column does not suspend buy-first eligibility.
export function officialEligibilityUrls(date) {
  const [year, month, day] = date.split('-');
  const roc = [Number(year) - 1911, month, day].join('/');
  return {
    TWSE: 'https://www.twse.com.tw/rwd/zh/dayTrading/TWTB4U?date=' + year + month + day + '&selectType=All&response=json',
    TPEX: 'https://www.tpex.org.tw/web/stock/trading/intraday_trading/intraday_trading_list_result.php?l=zh-tw&o=json&d=' + encodeURIComponent(roc),
  };
}

function codes(rows, position, namePosition) {
  const seen = new Set();
  for (const row of rows) {
    const code = row?.[position];
    if (typeof code !== 'string' || !/^[0-9A-Z]{4,8}$/.test(code) || seen.has(code) ||
        typeof row[namePosition] !== 'string' || !row[namePosition].trim()) {
      throw Error('官方標的代號重複或格式異常');
    }
    seen.add(code);
  }
  return seen;
}

function readTable(market, payload, date) {
  const twse = market === 'TWSE';
  const [y, m, d] = date.split('-').map(Number);
  const title = twse ? new RegExp('^' + (y - 1911) + '年0?' + m + '月0?' + d + '日\\s+當日沖銷交易標的(?:及成交量值)?$') : /^現股當沖交易標的$/;
  const tables = payload?.tables?.filter(table => title.test(table.title)) ?? [];
  const table = tables[0];
  const total = twse ? table?.total : table?.totalCount;
  const roc = typeof table?.date === 'string' && /^(\d{3})\/(\d{1,2})\/(\d{1,2})$/.exec(table.date);
  const localDateMatches = roc && Number(roc[1]) === y - 1911 && Number(roc[2]) === m && Number(roc[3]) === d;
  const codeIndex = table?.fields?.indexOf('證券代號') ?? -1;
  const nameIndex = table?.fields?.indexOf('證券名稱') ?? -1;
  // TWSE publishes the same-day eligibility list ahead of its evening statistics.
  // Both forms identify the suspension column; its flag applies to sell-first only.
  const shortOnlyFlag = table?.fields?.some(field =>
    typeof field === 'string' && field.replace(/\s+/g, '') === '暫停現股賣出後現款買進當沖註記');

  if (payload?.date !== date.replaceAll('-', '') ||
      (twse ? payload.stat !== 'OK' || payload.selectType !== 'All' :
        payload.stat !== 'ok' || !localDateMatches) ||
      tables.length !== 1 || !Array.isArray(table?.data) || total !== table.data.length ||
      codeIndex < 0 || nameIndex < 0 || (twse && !shortOnlyFlag) || total < (twse ? 800 : 600) ||
      (!twse && !Array.isArray(table.disposalData))) {
    throw Error(market + ' 當沖標的清單日期、範圍或欄位未核驗');
  }
  return {
    eligible: codes(table.data, codeIndex, nameIndex),
    restricted: codes(table.disposalData ?? [], 0, 1),
  };
}

export function buildNextDayEligibility({date, quotes, exclusions, sources}) {
  if (exclusions?.ready !== true || exclusions.date !== date ||
      !['twseCodes', 'tpexCodes', 'specialCodes'].every(key =>
        Array.isArray(exclusions[key]) && exclusions[key].every(code => /^\d{4,6}$/.test(code)))) {
    throw Error('變更交易及特殊證券名單尚未核驗');
  }
  const twse = readTable('TWSE', sources.TWSE, date);
  const tpex = readTable('TPEX', sources.TPEX, date);
  for (const code of exclusions.twseCodes) twse.restricted.add(code);
  for (const code of exclusions.tpexCodes) tpex.restricted.add(code);
  const special = new Set(exclusions.specialCodes);
  const lookup = {TWSE: twse, TPEX: tpex};
  const membership = new Map();
  for (const quote of quotes) {
    const exchange = lookup[quote.market];
    membership.set(quote.code, {
      date, verified: true,
      eligible: exchange.eligible.has(quote.code),
      restricted: exchange.restricted.has(quote.code) || special.has(quote.code),
    });
  }
  return {
    membership,
    counts: {
      TWSE: {listed: twse.eligible.size, restricted: twse.restricted.size},
      TPEX: {listed: tpex.eligible.size, restricted: tpex.restricted.size},
    },
  };
}
