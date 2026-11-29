import { setTimeout as delay } from 'node:timers/promises';
import { createHash } from 'node:crypto';

const site = 'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const market = new URL('https://shitou-taiwanmarket-api.d318426.workers.dev/');
const stock = new URL('https://shitou-agent-fib-api.d318426.workers.dev/');
const version = await fetch(new URL('version-v50.js', site), {signal: AbortSignal.timeout(15000)})
  .then(async response => ({http: response.status, version: (await response.text()).match(/DISPLAY='(V\d+\.\d+)'/)?.[1]}))
  .catch(error => ({error: error.name}));
console.log('PAGES_VERSION', JSON.stringify(version));

const marketSnapshot = new URL(market);
marketSnapshot.searchParams.set('market', 'ALL_STOCKS');
const snapshots = await Promise.allSettled([new URL('data/market/latest.json',site), marketSnapshot].map(async url => {
  const response = await fetch(url, {signal: AbortSignal.timeout(25000)});
  const json=await response.json();
  return {origin:url.origin,http:response.status,date:json.tradeDateIso||json.meta?.completedTradeDate,
    digest:json.contentSha256||json.meta?.snapshotContentSha256,rows:json.rows?.length,
    cors:response.headers.get('access-control-allow-origin')};
}));
console.log('MARKET_SNAPSHOT_PROBE', JSON.stringify(snapshots));

async function fetchCore(endpoint, parameters, fromProxy) {
  const url = new URL(endpoint);
  url.search = new URLSearchParams({...parameters, profile: 'CORE'});
  const started = performance.now();
  try {
    const response = await fetch(url, {
      headers: {Accept: 'application/json', Origin: new URL(site).origin},
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    });
    let body;
    try { body = await response.json(); } catch {}
    const result = fromProxy ? body?.results?.[0] : null;
    const data = fromProxy ? result?.data : body;
    const error = result?.ok === false ? result.error : body?.error || body?.error_name;
    const bars = data?.dailySeries;
    return {
      http: response.status,
      cors: response.headers.get('access-control-allow-origin'),
      elapsedMs: Math.round(performance.now() - started),
      error: error ? String(error).slice(0,240) : null,
      failureCode: result?.failureCode ?? body?.error_code ?? null,
      valid: response.ok && (!fromProxy || result?.ok === true) && data?.scanLiteProfile?.profile === 'CORE' && Array.isArray(bars),
      date: data?.closeDate,
      bars: bars?.length,
      upstream: data?.version,
      historyHash: Array.isArray(bars) ? createHash('sha256').update(JSON.stringify(bars)).digest('hex') : null,
    };
  } catch (error) {
    return {error: error.name, elapsedMs: Math.round(performance.now() - started), valid: false};
  }
}

// Sixteen evenly spaced samples from the actual 2026-11-27 daytrade phase-one queue.
for (const code of ['6199','2610','4916','6443','7765','2367','1303','2049','3305','1409','3026','3707','3714','3055','5475','1416']) {
  const proxy = await fetchCore(market, {market: 'DEEP_SCAN', codes: code}, true);
  const direct = await fetchCore(stock, {stock: code, mode: 'SCAN_LITE'}, false);
  const sameHistory = proxy.valid && direct.valid && proxy.date === direct.date && proxy.historyHash === direct.historyHash;
  console.log('CORE_SAMPLE', JSON.stringify({code, proxy, direct, sameHistory}));
  await delay(1000);
}
