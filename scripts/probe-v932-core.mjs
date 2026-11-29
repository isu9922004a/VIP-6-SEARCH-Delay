import { setTimeout as delay } from 'node:timers/promises';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const site = 'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const getEndpoint = (name) => new URL(html.match(new RegExp(`const ${name}="([^"]+)"`))[1]);
const market = getEndpoint('MARKET_API_BASE_URL');
const stock = getEndpoint('API_BASE_URL');
const version = await fetch(new URL('version-v50.js', site), {signal: AbortSignal.timeout(15000)})
  .then(async response => ({http: response.status, version: (await response.text()).match(/DISPLAY='(V\d+\.\d+)'/)?.[1]}))
  .catch(error => ({error: error.name}));
console.log('PAGES_VERSION', JSON.stringify(version));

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
      error: error ? String(error).slice(0,180) : null,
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

for (const code of ['2330','2454','3701','5274','5347','6614']) {
  const proxy = await fetchCore(market, {market: 'DEEP_SCAN', codes: code}, true);
  const direct = await fetchCore(stock, {stock: code, mode: 'SCAN_LITE'}, false);
  const sameHistory = proxy.valid && direct.valid && proxy.date === direct.date && proxy.historyHash === direct.historyHash;
  console.log('CORE_SAMPLE', JSON.stringify({code, proxy, direct, sameHistory}));
  await delay(1000);
}
