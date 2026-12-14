import test from 'node:test';
import assert from 'node:assert/strict';
import {fundamentalView,mountFundamental,rankingNote} from '../../fundamental-card-v953.mjs';

const input={date:'2026-12-14',code:'1229',market:'TWSE'};
const row={market:'TWSE',revenueMonth:'2026-11',revenue3mYoYPct:18,quarter:'2026-Q3',quarterBasis:'YTD',operatingMarginPct:8.3,operatingMarginYoyPp:-2.1};
const snapshot={schema:'FUNDAMENTAL_CHECK_V953',asOf:'2026-12-14',rows:{1229:row}};
const view=changes=>fundamentalView({...snapshot,rows:{1229:{...row,...changes}}},input);

test('periods, percent versus percentage points, cumulative versus single-quarter basis',()=>{
 const copy=structuredClone(snapshot),result=fundamentalView(snapshot,input);
 assert.deepEqual(snapshot,copy);
 assert.match(result.sales,/2026-11.*近 3 月.*\+18%/);
 assert.match(result.profit,/2026 Q3 累計營益率 8.3%.*-2.1 個百分點/);
 assert.match(result.summary,/營收增加.*利潤變少/);
 assert.match(view({quarterBasis:'SINGLE',operatingMarginYoyPp:0}).profit,/單季營益率.* 0 個百分點/);
 const incomplete=view({operatingMarginYoyPp:null});
 assert.match(incomplete.profit,/8.3%.*暫未核對/);
 assert.equal(incomplete.summary,'');
});

test('no future snapshot, invalid dates, unclosed periods, fabricated zeroes or cross-market values',()=>{
 for(const asOf of ['2026-12-15','2026-11-31','',null])assert.equal(fundamentalView({...snapshot,asOf},input),null);
 assert.equal(fundamentalView({...snapshot,schema:'OTHER'},input),null);
 assert.equal(fundamentalView(snapshot,{...input,code:'3008'}),null);
 assert.equal(view({market:'TPEX'}),null);
 assert.equal(view({revenueMonth:'2026-12',quarter:'2026-Q4'}),null);
 assert.equal(view({revenue3mYoYPct:null,quarterBasis:null}),null);
 assert.match(view({revenue3mYoYPct:null}).sales,/暫未核對/);
 assert.match(view({operatingMarginPct:null}).profit,/暫未核對/);
});

test('late response cannot overwrite a new selection; missing data leaves the report usable',async()=>{
 const host={ownerDocument:{createElement(){return {}}},replaceChildren(...nodes){this.nodes=nodes;},append(...nodes){this.nodes.push(...nodes);}};
 let reply;
 const render=mountFundamental(host,q=>q.code==='1229'?new Promise(resolve=>{reply=resolve;}):Promise.reject(new Error('offline')));
 const early=render(input);
 await render({...input,code:'3008'});
 reply(view({}));await early;
 assert.match(host.nodes[1].textContent,/暫未核對/);
 await render(null);assert.equal(host.hidden,true);assert.deepEqual(host.nodes,[]);
});

test('expanded ranking details share one request; unavailable results do not acquire a score',async t=>{
 let reads=0;
 t.mock.method(globalThis,'fetch',async url=>{
  assert.ok(url.pathname.endsWith('/data/fundamental-check/latest.json'));
  reads++;return {ok:true,json:async()=>snapshot};
 });
 const [ok,missing]=await Promise.all([rankingNote(input),rankingNote({...input,code:'3008'})]);
 assert.equal(reads,1);
 assert.match(ok,/本業：.*2026-11.*累計營益率.*2026-12-14/);
 assert.equal(missing,'本業：暫未核對');
});
