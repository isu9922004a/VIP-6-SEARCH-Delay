'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {missingEvidence} = require('../daytrade-publication-readiness.cjs');
const date = '2026-12-14';
const hash = 'a'.repeat(64);
const fixture = () => ({
  market: {tradeDateIso: date, marketCoverageReady: true, contentSha256: hash},
  index: {closeDate: date, completed: true},
  history: {verified: true, date, snapshotContentSha256: hash},
});
test('all completed-session local inputs may start the publisher', () => {
  assert.equal(missingEvidence(fixture(), date), null);
});
test('stale or incomplete market data cannot start publication', () => {
  const input = fixture();
  assert.equal(missingEvidence(input, '2026-12-15'), 'completed market snapshot');
  input.market.marketCoverageReady = false;
  assert.equal(missingEvidence(input, date), 'completed market snapshot');
});
test('an incomplete or stale index waits for the next event', () => {
  const input = fixture();
  input.index.completed = false;
  assert.equal(missingEvidence(input, date), 'completed index');
  input.index.completed = true;
  input.index.closeDate = '2026-12-11';
  assert.equal(missingEvidence(input, date), 'completed index');
});
test('unverified or mismatched daily history cannot start publication', () => {
  const input = fixture();
  input.history.snapshotContentSha256 = 'b'.repeat(64);
  assert.equal(missingEvidence(input, date), 'matching official stock history');
  input.history.snapshotContentSha256 = hash;
  input.history.verified = false;
  assert.equal(missingEvidence(input, date), 'matching official stock history');
});
