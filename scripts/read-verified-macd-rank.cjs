'use strict';

const assert = require('node:assert/strict');
const {isDeepStrictEqual} = require('node:util');
const core = require('../enhanced-macd-v923.js');
const engine = require('../macd-plus-filter-v1.js');

const sha256 = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const officialUrl = (value, market) => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      (market === 'TWSE' ? ['www.twse.com.tw','openapi.twse.com.tw'].includes(url.hostname) : url.hostname === 'www.tpex.org.tw');
  } catch { return false; }
};

module.exports = function readVerifiedMacdRank(evidence, market, date) {
  const {sources, historySources, sessions, result} = evidence;
  assert.ok(evidence.schema === 'ENHANCED_MACD_SCAN_V2' && evidence.version === core.VERSION &&
    evidence.date === date && market.tradeDateIso === date && sha256(market.contentSha256) &&
    evidence.snapshotHash === market.contentSha256, 'MACD evidence must match the official session and market snapshot');
  assert.ok(evidence.volumeUnit === 'shares' && evidence.capitalUnit === 'NTD' &&
    evidence.priceBasis === 'UNADJUSTED_OFFICIAL_OHLC', 'MACD evidence units differ');
  assert.ok(Array.isArray(sessions) && sessions.length >= core.WINDOW && sessions.length <= core.HISTORY_SESSIONS &&
    sessions.at(-1) === date && sessions.every((day, i) => core.validDate(day) && (!i || day > sessions[i-1])), 'MACD session window invalid');
  const markets = ['TWSE','TPEX'];
  const datasets = ['quotes','companies','status'];
  assert.ok(Array.isArray(sources) && sources.length === 6 && new Set(sources.map(x=>x.market+':'+x.dataset)).size === 6 &&
    sources.every(x => markets.includes(x.market) && datasets.includes(x.dataset) &&
      (x.date === date || (x.dataset === 'companies' && core.validDate(x.date) && x.date >= sessions.at(-2) && x.date < date)) &&
      x.status === 200 && sha256(x.sha256) && officialUrl(x.source,x.market)), 'MACD official source receipts incomplete');
  const sessionSet = new Set(sessions);
  assert.ok(Array.isArray(historySources) && historySources.length === sessions.length*2 &&
    new Set(historySources.map(x=>x.market+':'+x.date)).size === sessions.length*2 &&
    historySources.every(x => markets.includes(x.market) && sessionSet.has(x.date) &&
      sha256(x.sha256) && officialUrl(x.source,x.market)), 'MACD historical receipts incomplete');
  assert.ok(result?.date === date && result.complete === true && result.errors?.length === 0 &&
    result.incomplete?.length === 0 && Number.isSafeInteger(result.total) && result.total >= market.rows.length &&
    markets.every(m=>Number.isSafeInteger(result.pool?.[m]?.total) && result.pool[m].total > 0 && Number.isSafeInteger(result.pool[m].common) && result.pool[m].common >= 0 && result.pool[m].common <= result.pool[m].total) &&
    markets.reduce((sum,m)=>sum+result.pool[m].total,0) === result.total &&
    Array.isArray(result.qualified), 'MACD report has incomplete coverage');
  const {qualified} = result;
  assert.ok(qualified.every(x => x.date === date && x.qualifiesA === true && Number.isFinite(x.score?.total) &&
    markets.includes(x.market) && ['cross','volume','capital'].every(k=>x.gates?.[k] === true)) &&
    new Set(qualified.map(x=>x.code)).size === qualified.length, 'MACD candidate invalid');
  const sorted = [...qualified].sort((a,b)=>b.score.total-a.score.total || a.code.localeCompare(b.code,'en') || a.market.localeCompare(b.market,'en'));
  assert.ok(isDeepStrictEqual(sorted,qualified) && isDeepStrictEqual(result.top8,qualified.slice(0,8)), 'MACD candidate order differs');
  const industries = new Map(market.rows.map(x=>[x.code,x.industryName || x.industry || '']));
  const rows = qualified.map(raw => {
    const {code,name,close,tradeDate,totalScore,volRatio5,paidInCapitalNtd} = engine.convertEnhancedCandidate(raw,industries.get(raw.code),sessions.at(-2));
    return {code,name,close,date:tradeDate,score:totalScore,volumeRatio:volRatio5,capital:paidInCapitalNtd};
  });
  return {date,snapshotHash:evidence.snapshotHash,total:result.total,scanned:result.total,planned:result.total,
    deferred:0,complete:true,unavailable:0,coverage:{data:0,failed:0,pending:0,deferred:0,unparsed:0},
    funnelStats:{universe:result.pool.TWSE.common+result.pool.TPEX.common,initial:'3 項',deep:'完整',qualified:rows.length,
      reasons:{},...result.funnelStats},
    formal:rows.length,rows,observations:[],top8:rows.slice(0,8)};
};
