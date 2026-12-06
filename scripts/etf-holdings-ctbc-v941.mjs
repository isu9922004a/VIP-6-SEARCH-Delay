import {normalizeFundSnapshot, STOCK_SHARES_BASIS} from '../etf-holdings-data-v941.mjs';

const source = {name:'中信投信｜申購買回清單：股票實際持股',url:'https://www.ctbcinvestments.com/Etf/Buyback'};
const number = value => {
  const raw = String(value ?? '');
  return /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw) ? Number(raw.replaceAll(',', '')) : NaN;
};
const slash = value => String(value ?? '').replaceAll('/', '-');

export function parseCtbcHoldings(payload, {code, date, nextDate, quotes}) {
  const entries = payload?.Data?.Data;
  const meta = entries?.[0];
  const stock = payload?.Data?.Detail?.filter(group => group.Code === 'STOCK');
  const table = stock?.[0];
  if (payload?.ResultCode !== 0 || entries?.length !== 1 || code !== '00406A' ||
      meta.ETF_ID !== code || meta.FID !== 'E0038' || meta.幣別 !== 'TWD' ||
      nextDate <= date || slash(meta.公告日) !== nextDate || slash(meta.淨值日期) !== date ||
      slash(meta.每受益權單位淨資產價值DATE) !== date || meta.NAV_DATE?.slice(0,10) !== date ||
      stock?.length !== 1 || table.Name !== '股票' || !Array.isArray(table.Data) || !table.Data.length) {
    throw new Error('中信基金、申報日、持股基準日或股票表未核驗');
  }
  const nav = number(meta.基金淨資產價值), declared = number(table.Sum);
  if (!(nav > 0 && declared > 0 && declared <= 100) || !quotes?.size)
    throw new Error('中信基金淨資產、組合配置或官方行情未核驗');
  let total = 0, matched = 0;
  const rows = table.Data.map(row => {
    const shares = number(row.qty_), price = number(row.price_), value = number(row.amount_), weight = number(row.weights_);
    if (row.invtp_ !== 'STOCK' || row.cur_ !== 'TWD' || !/^\d{4,6}[A-Z]?$/.test(row.code_) ||
        !Number.isSafeInteger(shares) || shares <= 0 || !(price > 0 && value > 0 && weight >= 0 && weight <= 100) ||
        Math.abs(shares * price - value) > 1 || Math.abs(value / nav * 100 - weight) > 0.05)
      throw new Error('中信股票持股股數與市值不符');
    const q = quotes.get(row.code_);
    if (q?.date === date) {
      if (Math.abs(q.close - price) > 0.011) throw new Error('中信持股價格與同日官方行情不符');
      matched++;
    }
    total += value;
    return {code:row.code_, name:row.name_, shares};
  });
  if (matched < Math.ceil(rows.length * 0.9) || Math.abs(total / nav * 100 - declared) > 0.05)
    throw new Error('中信股票清單完整度未核驗');
  return normalizeFundSnapshot({code,date,basis:STOCK_SHARES_BASIS,source,rows},code,date);
}

export async function fetchCtbcHoldings(args) {
  // The public issuer form uses the PCF announcement date, not the underlying
  // effective holdings date. Never consume the derivatives/CASH or per-unit fields.
  const token = 'www.ctbcinvestments.com';
  const response = await fetch('https://www.ctbcinvestments.com.tw/API/etf/Buyback?token=' + token, {
    method:'POST', signal:args.signal, headers:{'Content-Type':'application/json; charset=utf-8',Accept:'application/json'},
    body:JSON.stringify({token,FID:'E0038',StartDate:args.nextDate})
  });
  if (!response.ok) throw new Error('中信投信回覆 HTTP ' + response.status);
  return parseCtbcHoldings(await response.json(), args);
}
