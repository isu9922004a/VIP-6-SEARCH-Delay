import {readFile, mkdir, writeFile} from 'node:fs/promises';

const {tradeDate, tradeDateIso} = JSON.parse(await readFile('data/market/latest.json', 'utf8'));
const [year, month, day] = tradeDateIso.split('-');
const rocDate = [Number(year) - 1911, month, day].join('/');
const tpex = 'https://www.tpex.org.tw';
const legacy = tpex + '/web/stock/trading/intraday_trading/intraday_trading_list_result.php';
const sources = {
  twse: 'https://www.twse.com.tw/rwd/zh/dayTrading/TWTB4U?date=' + tradeDate + '&selectType=All&response=json',
  tpex: legacy + '?l=zh-tw&o=json&d=' + encodeURIComponent(rocDate),
  tpexCsv: legacy + '?l=zh-tw&o=data&d=' + encodeURIComponent(rocDate),
  tpexSwagger: tpex + '/openapi/swagger.json',
};
const directory = '/tmp/nextday-daytrade-source';
await mkdir(directory, {recursive: true});
const results = await Promise.allSettled(Object.entries(sources).map(async ([key, source]) => {
  const response = await fetch(source, {signal: AbortSignal.timeout(30_000)});
  if (!response.ok) throw Error(key + ' HTTP ' + response.status);
  const body = await response.text();
  await writeFile(directory + '/' + key + '.txt', body);
  try {
    const payload = JSON.parse(body);
    if (key === 'tpexSwagger') {
      const matches = Object.entries(payload.paths).filter(([, value]) => /現股當沖交易標的/.test(value.get?.summary));
      console.log(key, JSON.stringify(matches.map(([route, value]) => [route, value.get?.summary])));
      return;
    }
    const shape = Object.fromEntries(Object.entries(payload).map(([field, value]) =>
      [field, Array.isArray(value) ? {length: value.length, sample: value.slice(0, 1)} : value]));
    console.log(key, JSON.stringify(shape).slice(0, 2500));
  } catch {
    console.log(key, body.slice(0, 800));
  }
}));
for (const item of results) if (item.status === 'rejected') console.error(item.reason.message);
if (results[0].status !== 'fulfilled' || results.slice(1).every(item => item.status === 'rejected')) process.exitCode = 1;
