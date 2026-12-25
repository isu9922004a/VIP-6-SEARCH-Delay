import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {setImmediate} from 'node:timers/promises';

const source = readFileSync(new URL('../../ux-enhance-v1.js',import.meta.url),'utf8');
const market = {tradeDateIso:'2026-12-24', tradeDate:'20261224', marketCoverageReady:true,
  counts:{totalRows:1}, rows:[{quoteDate:'20261224',pct:1}]};
const index = {completed:true, closeDate:market.tradeDateIso, close:100,
  dailySeries:Array.from({length:60},()=>({date:market.tradeDateIso,close:100}))};

async function banner(mkt, taiex) {
  const elements = {uxRegimeBadge:{}, uxRegimeHint:{}, uxRegimeStats:{}};
  let calls = 0;
  runInNewContext(source, {
    document:{querySelector:()=>null, getElementById:id=>elements[id]},
    AbortController, setTimeout, clearTimeout,
    fetch: async path => {
      const data = path.includes('TAIEX') ? taiex : mkt;
      return {ok:!!data, status:data?200:503, json:async()=>data};
    },
    ShitouStrategyEnhanceV1:{evaluateMarketRegime:()=>{
      calls++;
      return {label:'判讀完成', positionHint:'測試倉位', breadthRatio:1};
    }}
  });
  await setImmediate();
  return {calls, label:elements.uxRegimeBadge.textContent, hint:elements.uxRegimeHint.textContent};
}

test('only a complete matched pair can generate position guidance', async () => {
  assert.deepEqual(await banner(market,index), {calls:1,label:'判讀完成',hint:'測試倉位'});
  for (const [m,i] of [[null,null],[market,null],[null,index],[market,{...index,completed:false}],
    [market,{...index,closeDate:'2026-12-23'}],[market,{...index,dailySeries:[]}],
    [{...market,rows:[]},index],[{...market,rows:[{quoteDate:'20261223',pct:1}]},index]]) {
    const result = await banner(m,i);
    assert.equal(result.calls,0);
    assert.equal(result.label,'暫無判讀');
    assert.match(result.hint,/稍後重新整理/);
  }
});
