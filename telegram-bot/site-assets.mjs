const pages = 'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const allowedPaths = /^\/data\/(?:pattern-v948|fundamental-check\/(?:latest|archive-index|archive\/\d{4}-\d{2}-\d{2})|index\/TAIEX|kronos\/TAIEX|kronos-future\/(?:manifest|TAIEX)|market\/(?:latest|research-calendar)|nextday-daytrade\/(?:latest|archive\/\d{4}-\d{2}-\d{2}-[a-f0-9]{64})|research\/(?:manifest|\d{4}-\d{2}-\d{2}\/\d{4,6})|postmarket-brief\/\d{4}-\d{2}-\d{2}|postmarket-breadth\/latest|chips\/(?:manifest|releases\/[a-f0-9]{20}\/(?:sector-flow|stocks-latest))|main-force-lifeline\/latest|low-base-breakout\/(?:latest|fundamentals\/\d{4}-\d{2}-\d{2})|enhanced-macd\/latest|web-strategy-ranks\/\d{4}-\d{2}-\d{2}\/(?:manifest|strategy-[1-6]|manual-strategy-[134](?:\.receipt)?))\.json$/;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== 'https://site-assets.internal' || url.search || url.hash || !allowedPaths.test(url.pathname)) {
      return new Response(null, {status: 404});
    }
    const target = new URL(url.pathname.slice(1), pages);
    try {
      const response = await fetch(target.href, {
        headers: {Accept: 'application/json', 'Cache-Control': 'no-cache'},
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 404) return new Response(null, {status: 404});
      if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) {
        return new Response(null, {status: 502});
      }
      return new Response(response.body, {headers: {'Content-Type': 'application/json'}});
    } catch {
      return new Response(null, {status: 502});
    }
  },
};
