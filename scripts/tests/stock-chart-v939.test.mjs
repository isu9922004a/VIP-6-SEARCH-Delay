import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildStockChartModel} from '../../stock-chart-v939.mjs';

const fixture = JSON.parse(await readFile(new URL('../../data/research/2026-12-04/6614.json', import.meta.url)));
const real = () => structuredClone(fixture);

test('6614: official historical bars, price averages, volume and independent volume ratios', () => {
  const m = buildStockChartModel(real());
  assert.equal(m.ok, true);
  assert.equal(m.code, '6614');
  assert.equal(m.rows.length, 160);
  assert.equal(m.date, '2026-12-04');
  const last = m.rows.at(-1);
  assert.equal(last.close, 60.2);
  assert.equal(last.ma5, 53.1);
  assert.equal(last.ma20, 42.65);
  assert.equal(last.ma60.toFixed(3), '37.695');
  assert.equal(last.vma5, 5_275_247);
  assert.equal(m.stats.today, 4_430_322);
  assert.equal(m.stats.yesterday, 3_793_019);
  assert.equal(m.stats.vsPrevious.toFixed(2), '1.17');
  assert.equal(m.stats.vsPrior5.toFixed(2), '0.92');
  assert.equal(m.rows[3].ma5, null);
  assert.equal(m.rows[58].ma60, null);
});

test('reject current quote date mismatch, a future bar, incomplete input or changed candle identity', () => {
  for (const corrupt of [
    x => { x.dayOnly = false; x.dailySeriesMeta.onlyCompletedBars = false; },
    x => { x.marketDate = '2026-12-07'; },
    x => { x.canonicalBars[1].date = '2026-12-07'; },
    x => { x.canonicalBars[1].stock = '2330'; },
    x => { x.canonicalBars[1].open = x.canonicalBars[1].high + 1; },
    x => { x.canonicalBars[1].close += .01; },
    x => { x.close = 23; },
    x => { x.priceAdjustmentConsistent = false; },
  ]) {
    const r = real(); corrupt(r);
    assert.equal(buildStockChartModel(r).ok, false);
  }
});

test('preserve prices with unavailable or inconsistent volume; do not treat null as zero', () => {
  const noUnit = real();
  noUnit.volumeUnit = 'unknown';
  const withoutVolume = buildStockChartModel(noUnit);
  assert.equal(withoutVolume.ok, true);
  assert.ok(withoutVolume.rows.every(x => x.volume === null && x.vma5 === null));
  assert.deepEqual(withoutVolume.stats, {today:null, yesterday:null, prior5:null, vsPrevious:null, vsPrior5:null, atr:null});

  const mixed = real();
  mixed.canonicalBars.at(-1).volume /= 10;
  assert.equal(buildStockChartModel(mixed).volumeAvailable, false);

  const missingRecent = real();
  for (const rows of [missingRecent.canonicalBars, missingRecent.dailySeries]) rows.at(-2).volume = null;
  const partial = buildStockChartModel(missingRecent);
  assert.equal(partial.stats.today, 4_430_322);
  assert.equal(partial.stats.yesterday, null);
  assert.equal(partial.stats.vsPrior5, null);
  assert.equal(partial.rows.at(-1).vma5, null);
  assert.equal(partial.rows.at(-1).ma5, 53.1);
});

test('a missing official trading date is neither yesterday nor a continuous moving-average window', () => {
  const r = real();
  for (const rows of [r.canonicalBars, r.dailySeries]) rows.splice(-2, 1);
  r.dailySeriesMeta.returnedBars--;
  r.dataContract.historyBarCount--;
  const result = buildStockChartModel(r);
  assert.equal(result.ok, true);
  assert.equal(result.stats.yesterday, null);
  assert.equal(result.stats.vsPrior5, null);
  assert.equal(result.rows.at(-1).ma20, null);
});

test('shared verified daily-only report stays usable without a standalone dataContract', () => {
  const r = real();
  delete r.dataContract;
  delete r.officialArchiveEvidence;
  r.dailyBasisV2 = {profile:'DAILY_ONLY',date:r.closeDate,snapshotVerified:true,bars:160,latestVolumeReconciled:true,sourceVolumeUnit:'shares'};
  assert.equal(buildStockChartModel(r).stats.today, 4_430_322);
  r.dailyBasisV2.sourceVolumeWarning = true;
  assert.equal(buildStockChartModel(r).stats.today, null);
});

const priceWindow = () => ({
  code:fixture.stock, date:fixture.closeDate, bars:structuredClone(fixture.canonicalBars.slice(-26)),
  record:{market:fixture.market,state:'ALIGNED',atr14:3.9124},
});

test('ATR uses exactly the matching 26-session price window and never warms up from older candles', () => {
  const m = buildStockChartModel(real(), priceWindow());
  assert.equal(m.stats.atr.atr14.toFixed(4), '3.9124');
  assert.equal(m.stats.atr.label, '波動較大');
  assert.equal(m.stats.atr.atrPct.toFixed(1), '6.5');
  assert.ok(m.rows.slice(0,-12).every(row => row.atr14 === null));
  assert.ok(m.rows.slice(-12).every(row => row.atr14 > 0));
  assert.equal(m.rows.at(-1).atr14, m.stats.atr.atr14);
  const older = real();
  older.canonicalBars.at(-27).high += 100;
  older.dailySeries.at(-27).high += 100;
  assert.deepEqual(buildStockChartModel(older,priceWindow()).stats.atr, m.stats.atr);
});

test('old releases, other stocks, ex-rights, calendar gaps and mismatched quotes hide only ATR', () => {
  assert.equal(buildStockChartModel(real()).stats.atr, null);
  for (const corrupt of [
    p => { delete p.record.atr14; },
    p => { p.code = '2330'; },
    p => { p.record.state = 'EX_RIGHTS'; },
    p => { p.record.atr14 = 3.9125; },
    p => { p.bars[0].high += 1; },
    p => { p.bars.shift(); },
    (p, r) => { r.corporateActions = [{date:p.bars[0].date}]; },
    (p, r) => { r.tradingCalendar.dates.splice(r.tradingCalendar.dates.indexOf(p.bars[2].date),1); },
  ]) {
    const r = real(), evidence = priceWindow();
    corrupt(evidence,r);
    const m = buildStockChartModel(r,evidence);
    assert.equal(m.ok, true);
    assert.equal(m.stats.atr, null);
    assert.ok(m.rows.every(row => row.atr14 === null));
  }
});
