import stockWorker from './stock-worker.mjs';

export class StockAnalysis {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.pending = new Map();
  }

  async fetch(request) {
    const url = new URL(request.url);
    const parameters = url.searchParams;
    const mergeable = request.method === 'GET' &&
      ['nocache', 'debug', 'replay', 'assistant'].every(key => parameters.get(key) !== '1');
    if (!mergeable) return this.compute(request);

    // Service Binding and the same-stock direct fallback can refer to the same
    // FULL invocation. Keep the original computation running for both callers.
    parameters.sort();
    const taipei = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
    const session = taipei.slice(0, 10) + (taipei.slice(11, 16) >= '14:30' ? ' post-close' : ' pre-close');
    const key = session + ' ' + url.pathname + url.search;
    let execution = this.pending.get(key);
    if (!execution) {
      execution = this.compute(request).then(async response => ({
        body: response.body ? await response.arrayBuffer() : null,
        status: response.status,
        headers: response.headers
      })).finally(() => this.pending.delete(key));
      this.pending.set(key, execution);
      this.state.waitUntil?.(execution.catch(() => {}));
    }
    const result = await execution;
    return new Response(result.body, { status: result.status, headers: result.headers });
  }

  async compute(request) {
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
