import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseCapitalHoldings} from '../etf-holdings-capital-v941.mjs';
import test from 'node:test';
import {buildCloseQuotes, compareFundSnapshots} from '../../etf-holdings-data-v941.mjs';
import {assertAdjacentSession, parseNomuraAssets, refreshEtfHoldings} from '../update-etf-holdings-v941.mjs';

const date = '2026-12-04';
const previous = '2026-12-03';
const closed = {ready: true, closures: [], specialTradingDates: []};
const source = {name: 'test disclosure', url: 'https://test.invalid/holdings'};
const fund = {code: '00980A', name: 'test fund', category: 'active', adapter: 'test'};
const snapshot = (date, tuples, extras) => ({
  code: fund.code, date, basis: 'actual-stock-shares', source, ...extras,
  rows: tuples.map(([code, shares]) => ({code, name: code, shares}))
});
const quote = (date, code, close) => ({code, name: code, market: 'TWSE', quoteDate: date.replaceAll('-', ''), close});
const market = (date, rows) => ({tradeDateIso: date, marketCoverageReady: true, marketCalendar: closed, rows});
const fixture = (date, tuples) => ({
  TotalPages: -1, StatusCode: 0, Entries: {FundID: fund.code, Data: {
    FundAsset: {NavDate: date.replaceAll('-', '/'), Units: '1000', Aum: '1000'},
    Table: [{TableTitle: '股票', Columns: ['股票代號', '股票名稱', '股數', '權重(%)'].map(Name => ({Name})),
      Rows: tuples.map(([code, shares]) => [code, code, String(shares), '20'])},
    {TableTitle: '期貨', Rows: [['TX', '期貨', '5', '.25']]}]
  }}
});

test('actual shares yield four changes; stale or absent quote estimates remain null', () => {
  const quotes = buildCloseQuotes(market(date, [quote(date, '2330', 2260.2), quote(previous, '2454', 1500)]));
  const before = snapshot(previous, [['2330', 1000], ['2454', 1000], ['2308', 1500], ['2317', 500]]);
  const after = snapshot(date, [['2330', 1050], ['2454', 700], ['2383', 100], ['2317', 500]]);
  const r = compareFundSnapshots(fund, before, after, {quotes, asOf: date, previousDate: previous});
  assert.deepEqual(Object.fromEntries(r.changes.map(x => [x.code, [x.kind, x.deltaShares, x.estimatedNTD]])), {
    2308: ['exit', -1500, null], 2330: ['add', 50, 113010], 2383: ['new', 100, null], 2454: ['reduce', -300, null]
  });
  assert.throws(() => compareFundSnapshots(fund, {...before, basis:'creation-basket'}, after,
    {quotes, asOf: date, previousDate: previous}), /持股股數/);
  assert.throws(() => compareFundSnapshots(fund, before, {...after, source:{...source, name:'elsewhere'}},
    {quotes, asOf: date, previousDate: previous}), /口徑/);
});

test('Nomura normalizer rejects wrong-date fallback, incomplete or non-share data', () => {
  const x = fixture(previous, [['2330', 775000]]);
  assert.throws(() => parseNomuraAssets(x, fund.code, date), /日期/);
  assert.equal(parseNomuraAssets(x, fund.code, previous).rows[0].shares, 775000);
  assert.throws(() => parseNomuraAssets(fixture(previous, [['2330', '-'], ['2383', 100]]), fund.code, previous), /股數/);
  assert.throws(() => parseNomuraAssets(fixture(previous, [['2330', 1000], ['2330', 1000]]), fund.code, previous), /重複/);
  assert.throws(() => parseNomuraAssets(x, fund.code, previous,
    buildCloseQuotes(market(previous, [quote(previous, '2330', 200)]))), /同日收盤/);
  x.TotalPages = 2;
  assert.throws(() => parseNomuraAssets(x, fund.code, previous), /未核驗/);
});

test('do not treat a gap in the official quote archive as the preceding trading day', () => {
  assert.doesNotThrow(() => assertAdjacentSession(date, previous, closed));
  assert.doesNotThrow(() => assertAdjacentSession('2026-12-07', date, closed));
  assert.throws(() => assertAdjacentSession('2026-12-08', date, closed), /2026-12-07/);
  assert.doesNotThrow(() => assertAdjacentSession('2026-12-08', date, {
    ...closed, closures: [{date: '20261207'}]
  }));
});

test('one failure degrades independently; same-day verified archive survives an outage; reject rollback', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'etf-test-'));
  try {
    const output = join(temp, 'report');
    const marketDirectory = join(temp, 'market');
    await mkdir(join(marketDirectory, 'archive'), {recursive: true});
    const makeMarket = async (path, date) => writeFile(path, JSON.stringify(market(date, [quote(date, '2330', 2200)])));
    await makeMarket(join(marketDirectory, 'latest.json'), date);
    await makeMarket(join(marketDirectory, 'archive', previous + '.json'), previous);
    const catalog = {schema:'ETF_HOLDINGS_CATALOG_V941', funds: [fund, {...fund, code:'0050', category:'passive', adapter:'not-ready'}]};
    const args = {output, marketDirectory, catalog, now:new Date('2026-12-04T10:00:00Z'), logger:{}};
    const a = await refreshEtfHoldings({...args, adapters:{test: async ({date}) => snapshot(date, [['2330', date === previous ? 1000 : 1100]])}});
    assert.equal(a.updatedCount, 1);
    assert.equal(a.funds[0].changes[0].estimatedNTD, 220000);
    assert.match(a.funds[1].reason, /尚未建立/);
    const archived = JSON.parse(await readFile(join(output,'archive',date+'.json'),'utf8'));
    assert.deepEqual(archived, a);
    const b = await refreshEtfHoldings({...args, adapters:{test: async () => { throw Error('timeout'); }}});
    assert.deepEqual(b, a);
    await makeMarket(join(marketDirectory, 'latest.json'), previous);
    await makeMarket(join(marketDirectory, 'archive', '2026-12-02.json'), '2026-12-02');
    await assert.rejects(refreshEtfHoldings({...args, adapters:{}}), /倒退/);
    assert.deepEqual(JSON.parse(await readFile(join(output,'latest.json'),'utf8')), a);
  } finally { await rm(temp, {recursive:true,force:true}); }
});

test('Capital accepts the actual-day portfolio, not its later creation date or incomplete shares', () => {
  const nextDate = '2026-12-07';
  const code = '00982A';
  const raw = {code:200, data:{
    pcf:{fundName:'群益台灣精選強棒主動式ETF基金', date1:nextDate, date2:date, dollar:'TWD', totUnit:100000, nav:2000000, totStock:'5.0000'},
    stocks:[{date1:'2026/12/7 上午 12:00:00', stocNo:'2330', stocName:'台積電', weight:5, share:100, shareFormat:'100'}]
  }};
  const quotes = buildCloseQuotes(market(date, [quote(date, '2330', 1000)]));
  const args = {code, date, nextDate, quotes};
  assert.equal(parseCapitalHoldings(raw, args).rows[0].shares, 100);
  assert.throws(() => parseCapitalHoldings(raw, {...args, date:previous}), /持股日期/);
  assert.throws(() => parseCapitalHoldings({...raw, data:{...raw.data, stocks:[]}}, args), /未核驗/);
  const wrongTotal = structuredClone(raw);
  wrongTotal.data.pcf.totStock = '7.0000';
  assert.throws(() => parseCapitalHoldings(wrongTotal, args), /股票占比/);
  const wrongClose = buildCloseQuotes(market(date, [quote(date, '2330', 1100)]));
  assert.throws(() => parseCapitalHoldings(raw, {...args, quotes:wrongClose}), /同日收盤/);
});
