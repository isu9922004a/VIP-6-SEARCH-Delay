import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { StockAnalysis } from '../../stock-worker-do.mjs';

test('CORE and FULL stock requests use the same per-stock Durable Object and preserve the request', async () => {
  const calls = [];
  const env = {
    STOCK_ANALYSIS: {
      idFromName: stock => stock,
      get(id) {
        return { fetch(request) {
          calls.push({ id, request });
          return new Response('worker response');
        } };
      }
    }
  };
  const core = new Request('https://stock.example/?stock=2330&mode=SCAN_LITE&profile=CORE');
  const full = new Request('https://stock.example/?stock=2330');
  await worker.fetch(core, env);
  await worker.fetch(full, env);
  assert.deepEqual(calls, [{ id: '2330', request: core }, { id: '2330', request: full }]);
});

test('the existing stock handler retains its validation and CORS through the Durable Object', async () => {
  const req = new Request('https://stock.example/?stock=invalid');
  const throughObject = await new StockAnalysis({}, {}).fetch(req);
  const direct = await worker.fetch(req, {});
  assert.equal(throughObject.status, 400);
  assert.equal(throughObject.headers.get('Access-Control-Allow-Origin'), direct.headers.get('Access-Control-Allow-Origin'));
  assert.equal(throughObject.headers.get('X-Shitou-Compute'), 'sqlite-durable-object');
  assert.deepEqual(await throughObject.json(), await direct.json());
  const missing = await worker.fetch(new Request('https://stock.example/?stock=2330'), {});
  assert.equal(missing.status, 503);
  assert.equal((await missing.json()).failureCode, 'SOURCE_UNAVAILABLE');
});
