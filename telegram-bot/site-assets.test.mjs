import test from 'node:test';
import assert from 'node:assert/strict';
import gateway from './site-assets.mjs';
import { createDataFetcher } from './transport-v930.mjs';

const site = 'https://isu9922004a.github.io/VIP-6-SEARCH-Delay/';
const internal = 'https://site-assets.internal';

test('Telegram static service forwards the exact official data path without incoming credentials', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({url, options});
    return Response.json({closeDate: '2026-11-27'});
  });
  const env = {SITE_ASSETS: {fetch: (url, options) => gateway.fetch(new Request(url, options))}};
  const fetcher = createDataFetcher(env, {externalFetch: () => assert.fail('public fallback should not be used')});
  const expected = site + 'data/index/TAIEX.json';
  const response = await fetcher(expected, {headers: {authorization: 'Bearer fixture'}});
  assert.deepEqual(await response.json(), {closeDate: '2026-11-27'});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, expected);
  assert.equal(calls[0].options.redirect, 'manual');
  assert.equal(new Headers(calls[0].options.headers).has('authorization'), false);
  const denied = await Promise.all([
    gateway.fetch(new Request(internal + '/data/index/TAIEX.json?target=https://example.com')),
    gateway.fetch(new Request(internal + '/data/index/TAIEX.json', {method: 'POST'})),
    gateway.fetch(new Request(internal + '/data/index/OTHER.json')),
    gateway.fetch(new Request(internal + '/data/web-strategy-ranks/2026-11-27/strategy-7.json')),
    gateway.fetch(new Request('https://example.com/data/index/TAIEX.json')),
  ]);
  assert.ok(denied.every(result => result.status === 404));
  assert.equal(calls.length, 1);
});

test('Telegram static service distinguishes a missing archive from a redirect or HTML error page', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response(null, {status: 404}));
  const request = new Request(internal + '/data/web-strategy-ranks/2026-11-27/strategy-2.json');
  assert.equal((await gateway.fetch(request)).status, 404);
  for (const id of [4,5,6]) {
    assert.equal((await gateway.fetch(new Request(internal + `/data/web-strategy-ranks/2026-11-27/strategy-${id}.json`))).status, 404);
  }
  assert.equal(mock.mock.callCount(),4,'forward all numbered rank paths to Pages');
  mock.mock.mockImplementation(async () => new Response(null, {status: 302, headers: {location: 'https://example.com'}}));
  assert.equal((await gateway.fetch(request)).status, 502);
  mock.mock.mockImplementation(async () => new Response('<html>error</html>', {headers: {'content-type': 'text/html'}}));
  assert.equal((await gateway.fetch(request)).status, 502);
});

test('approved per-stock chips file works through the binding without public fallback',async t=>{
 const release='e6c41620377af59bb438';
 const file='data/chips/releases/'+release+'/stocks-latest.json';
 const calls=[];
 t.mock.method(globalThis,'fetch',async url=>{
  calls.push(url);
  return Response.json({releaseId:release});
 });
 const fetcher=createDataFetcher({SITE_ASSETS:{fetch:(url,init)=>gateway.fetch(new Request(url,init))}},
  {externalFetch:()=>assert.fail('unexpected fallback')});
 assert.equal((await (await fetcher(site+file)).json()).releaseId,release);
 for(const path of [file.replace(release,'latest'),file.replace('stocks-latest','other'),'data/chips/stocks-latest.json']){
  assert.equal((await gateway.fetch(new Request(internal+'/'+path))).status,404);
 }
 assert.deepEqual(calls,[site+file]);
});
