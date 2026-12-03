import {RULE_VERSION} from './nextday-daytrade-v1.mjs';
import {officialEligibilityUrls} from './nextday-daytrade-eligibility-v1.mjs';
import {verifiedTurnoverSource} from './nextday-daytrade-archive-v1.mjs';

const isHash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const archiveDirectory = 'data/nextday-daytrade/archive/';
const statuses = new Set(['CANDIDATE', 'EXCLUDED', 'FAIL', 'INSUFFICIENT_DATA', 'INSUFFICIENT_HISTORY']);

const watchReason = '無符合成本及停損條件的近端計畫';

function attachWatchlist(scan) {
  // This is a presentation-only view of verified exclusions. Do not change
  // candidates, completeness, the published schema, or the archive checksum.
  const observations = scan.complete ? scan.auditRows
    .filter(row => row.status === 'FAIL' && row.reason === watchReason)
    .map(({code, name, reason}) => ({code, name, reason}))
    .sort((a, b) => a.code.localeCompare(b.code, 'en')) : [];
  return {...scan, observations};
}

export async function readNextDayResult({market, release, verifyMarket, readText, cached}) {
  const date = market.tradeDateIso;
  const evidence = await verifyMarket(market, date);
  if (!evidence || release.date !== date || release.rules !== RULE_VERSION ||
      !isHash(release.contentSha256) || release.marketSha256 !== market.contentSha256 ||
      release.path !== archiveDirectory + date + '-' + release.contentSha256 + '.json') {
    throw Error('當沖榜單策略版本、交易日或行情指紋未對齊');
  }
  if (cached?.complete && cached.contentSha256 === release.contentSha256) return attachWatchlist(cached);

  const raw = await readText(release.path);
  const binary = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const actual = Array.from(new Uint8Array(binary), byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== release.contentSha256) throw Error('當沖封存指紋未通過核對');

  const {marketSha256, sources, turnoverSources, scan} = JSON.parse(raw);
  const origin = officialEligibilityUrls(date);
  if (marketSha256 !== release.marketSha256 || !Object.keys(origin).every(exchange =>
    sources?.[exchange]?.url === origin[exchange] && isHash(sources[exchange].sha256))) {
    throw Error('當沖封存來源未通過核對');
  }
  if (turnoverSources !== undefined && (!turnoverSources || typeof turnoverSources !== 'object' ||
      !Object.keys(turnoverSources).length || !Object.entries(turnoverSources).every(([exchange, source]) =>
        verifiedTurnoverSource(source, exchange, date)))) {
    throw Error('當沖成交量與成交金額來源未通過核對');
  }
  if (scan?.date !== date || scan.ruleVersion !== RULE_VERSION || scan.completed !== true ||
      scan.total !== market.rows.length || scan.done !== scan.total ||
      !Array.isArray(scan.auditRows) || scan.auditRows.length !== scan.total ||
      !Array.isArray(scan.candidates)) throw Error('當沖掃描未涵蓋全市場');
  const seen = new Set();
  const candidates = new Map();
  let unavailable = 0;
  let insufficientHistory = 0;
  for (const row of scan.auditRows) {
    if (row?.date !== date || row.ruleVersion !== RULE_VERSION || !statuses.has(row.status) ||
        !evidence.map.has(row.code) || seen.has(row.code)) throw Error('當沖掃描個股內容異常');
    seen.add(row.code);
    if (row.status === 'CANDIDATE') candidates.set(row.code, row);
    if (row.status === 'INSUFFICIENT_DATA') unavailable++;
    if (row.status === 'INSUFFICIENT_HISTORY') insufficientHistory++;
  }
  if (scan.unavailable !== unavailable || scan.insufficientHistory !== insufficientHistory ||
      scan.complete !== (unavailable === 0) || scan.candidates.length !== candidates.size ||
      scan.candidates.some(row => {
        const original = candidates.get(row?.code);
        if (original && JSON.stringify(row) === JSON.stringify(original)) {
          candidates.delete(row.code);
          return false;
        }
        return true;
      })) throw Error('當沖榜單條件與掃描核對不符');
  return attachWatchlist({...scan, contentSha256: actual});
}
