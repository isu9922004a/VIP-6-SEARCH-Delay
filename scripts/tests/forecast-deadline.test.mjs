import test from 'node:test';
import assert from 'node:assert/strict';
import {beforeForecastDeadline, forecastDeadline, assertForecastDeadline,forecastGeneratedInTime} from '../../forecast-deadline.mjs';
test('Taipei target-day midnight is allowed; 08:30 and after are not',()=>{
 const target='2026-12-30';
 for(const t of ['2026-12-29T23:59:59+08:00','2026-12-30T00:00:00+08:00','2026-12-30T08:29:59+08:00'])assert.ok(beforeForecastDeadline(target,new Date(t)));
 for(const t of ['2026-12-30T08:30:00+08:00','2026-12-30T09:00:00+08:00','2026-12-31T00:00:00+08:00']) assert.throws(()=>assertForecastDeadline(target,new Date(t)),/do not backfill/);
 assert.ok(Number.isNaN(forecastDeadline('2026-02-30')));
 assert.equal(beforeForecastDeadline(target,new Date(NaN)),false);
});
test('generation interval excludes pre-close and expired data',()=>{
 assert.equal(forecastGeneratedInTime('2026-12-29','2026-12-30','2026-12-29T13:29:59+08:00'),false);
 assert.equal(forecastGeneratedInTime('2026-12-29','2026-12-30','2026-12-30T08:29:59+08:00'),true);
 assert.equal(forecastGeneratedInTime('2026-12-29','2026-12-30','2026-12-30T08:30:00+08:00'),false);
});
