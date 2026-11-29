import stockWorker from './stock-worker.mjs';

export class StockAnalysis {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    const response = await stockWorker.fetch(request, this.env, this.state);
    const headers = new Headers(response.headers);
    headers.set('X-Shitou-Compute', 'sqlite-durable-object');
    headers.set('Access-Control-Expose-Headers', 'X-Shitou-Compute');
    return new Response(response.body, { status: response.status, headers });
  }
}

export default {
  fetch(request, env, ctx) {
    if (request.method !== 'GET') return stockWorker.fetch(request, env, ctx);
    const url = new URL(request.url);
    const stock = (url.searchParams.get('stock') || '2330').trim();
    if (!/^\d{4,6}$/.test(stock) || url.searchParams.get('assistant') === '1') {
      return stockWorker.fetch(request, env, ctx);
    }
    const analysis = env.STOCK_ANALYSIS;
    if (!analysis) {
      return Response.json({ stock, error: 'Stock analysis binding unavailable', failureCode: 'SOURCE_UNAVAILABLE' }, {
        status: 503,
        headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }
      });
    }
    return analysis.get(analysis.idFromName(stock)).fetch(request);
  }
};
