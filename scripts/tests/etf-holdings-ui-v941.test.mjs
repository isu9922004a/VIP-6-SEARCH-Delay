import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aggregateChanges, isReadyFund, selectFunds } from '../../etf-holdings-v941.mjs';

const dates = { asOf: '2026-12-04', previousDate: '2026-12-03' };
const fund = (code, category, changes, extra = {}) => ({ ...dates, code, category, changes, status: 'ready', ...extra });
const row = (code, name, kind, deltaShares, estimatedNTD) => ({ code, name, kind, deltaShares, estimatedNTD });

test('same-kind positions aggregate by stock without netting positive against negative', () => {
  const grouped = aggregateChanges(dates, [
    fund('00878', 'passive', [row('2330', '台積電', 'add', 1234, 1234000)]),
    fund('0050', 'passive', [row('2330', '台積電', 'exit', -500, -500000)]),
    fund('00980A', 'active', [row('2330', '台積電', 'add', 100, 100000)]),
  ]);
  assert.equal(grouped.add.length, 1);
  assert.equal(grouped.add[0].deltaShares, 1334);
  assert.equal(grouped.exit[0].deltaShares, -500);
  assert.deepEqual(grouped.add[0].funds, ['00878', '00980A']);
});

test('requires both matching dates, leaves missing valuations null and sorts decreases by magnitude', () => {
  const stale = fund('0050', 'passive', [row('9999', '舊資料', 'new', 99, 99)], { asOf: '2026-12-03' });
  assert.equal(isReadyFund(stale, dates), false);
  const grouped = aggregateChanges(dates, [
    stale,
    fund('00878', 'passive', [row('2330', '台積電', 'reduce', -10, -500), row('2317', '鴻海', 'reduce', -99, -2000)]),
    fund('00980A', 'active', [row('2330', '台積電', 'reduce', -99, null), row('2454', '聯發科', 'reduce', -11, -3000)]),
  ]);
  assert.deepEqual(grouped.new, []);
  assert.deepEqual(grouped.reduce.map(x => [x.code, x.estimatedNTD]), [['2454', -3000], ['2317', -2000], ['2330', null]]);
});

test('immediate search accepts Chinese stock name, stock number, and ETF code', () => {
  const all = [
    fund('00878', 'passive', [row('2330', '台積電', 'new', 20, 1000)]),
    fund('00980A', 'active', [row('2317', '鴻海', 'new', 10, 100)]),
  ];
  assert.equal(aggregateChanges(dates, all, '台積').new[0].code, '2330');
  assert.equal(aggregateChanges(dates, all, '２３３０').new[0].code, '2330');
  assert.equal(aggregateChanges(dates, all, '00980a').new[0].code, '2317');
  assert.equal(selectFunds(all, { category: 'active' })[0].code, '00980A');
  assert.equal(selectFunds(all, { fund: '00878' })[0].category, 'passive');
});
