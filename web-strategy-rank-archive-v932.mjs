const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const hashPattern = /^[a-f0-9]{64}$/;
const codePattern = /^\d{4,6}$/;
const rowFields = ['code', 'name', 'close', 'date'];

export function validateWebStrategyRank(archive, {strategy, date, universe, snapshotHash, historyManifestHash, version} = {}) {
  const r = archive;
  const coverage = r?.coverage;
  const count = (value) => Number.isSafeInteger(value) && value >= 0 && value <= universe;
  if (![1, 2, 3].includes(strategy) || !datePattern.test(date || '') || !Number.isSafeInteger(universe) || universe <= 0 ||
      !hashPattern.test(snapshotHash || '') || !hashPattern.test(historyManifestHash || '') ||
      r?.schema !== 'WEB_STRATEGY_RANK_ARCHIVE_V1' || r.strategy !== strategy || r.date !== date || r.total !== universe ||
      r.snapshotHash !== snapshotHash || r.historyManifestHash !== historyManifestHash || r.auditMode !== 'production' ||
      !/^V9\.\d+$/.test(r.testedVersion || '') || (version && r.testedVersion !== version) || typeof r.complete !== 'boolean' ||
      ![r.scanned,r.planned,r.deferred,r.unavailable,r.formal,coverage?.data,coverage?.failed,coverage?.pending,coverage?.deferred,coverage?.unparsed].every(count) ||
      r.scanned !== r.planned || r.deferred !== 0 || coverage.pending !== 0 || coverage.deferred !== r.deferred ||
      r.unavailable !== coverage.data + coverage.failed + coverage.pending + coverage.deferred || r.formal + r.unavailable > r.planned ||
      (r.complete && (r.unavailable !== 0 || coverage.unparsed !== 0)) ||
      !Array.isArray(r.rows) || r.rows.length !== r.formal || !Array.isArray(r.observations) ||
      r.rows.length + r.observations.length > r.planned || !Array.isArray(r.top8) || r.top8.length !== Math.min(8, r.formal)) return false;

  const seen = new Set();
  for (const row of [...r.rows, ...r.observations]) {
    if (typeof row?.code !== 'string' || !codePattern.test(row.code) || seen.has(row.code) ||
        typeof row.name !== 'string' || !row.name.trim() || !Number.isFinite(row.close) || row.close <= 0 ||
        String(row.date || '').replaceAll('-', '') !== date.replaceAll('-', '')) return false;
    seen.add(row.code);
  }
  return r.top8.every((row, index) => rowFields.every((key) => row?.[key] === r.rows[index]?.[key]));
}
