'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),P=require('../../scan-exclusions-rsi-v5328.js');
const source=fs.readFileSync(require.resolve('../../scan-report-rsi-v5328.js'),'utf8'),saved=JSON.parse(fs.readFileSync(require.resolve('../../data/market/latest.json'),'utf8'));
const indexFixture=require('../fixtures/v932-official-session-20261216/taiwan-index.json');
const HOLIDAY_SOURCE='https://openapi.twse.com.tw/v1/holidaySchedule/holidaySchedule';
function setup({day='2026-12-24',now=day+'T11:00:00Z',index=structuredClone(indexFixture),calendarUnavailable=false,localCalendarUnavailable=false,marketMutate,closureConflict=false,workerBundle=false}={}){
 const snapshot=structuredClone(saved),compact=day.replaceAll('-',''),timestamp=Date.parse(now);
 snapshot.tradeDate=compact;snapshot.tradeDateIso=day;
 for(const q of snapshot.rows)q.quoteDate=compact;
 for(const k of ['twseQuotes','tpexQuotes'])if(snapshot.sourceMeta?.[k])snapshot.sourceMeta[k].finalDate=compact;
 snapshot.marketCalendar={ready:true,source:HOLIDAY_SOURCE,closures:[{date:'20261023'},{date:'20270101'}],specialTradingDates:[{date:'20270104'}]};
 if(closureConflict)snapshot.marketCalendar.closures.push({date:'20261224'});
 snapshot.exclusionStatus={ready:true,date:day,twseCodes:[],tpexCodes:[],specialCodes:[]};
 marketMutate?.(snapshot);
 let workerCalls=0,marketRequests=0,calendarRequests=0;
 class FixedDate extends Date {constructor(...args){super(...(args.length?args:[timestamp]));}static now(){return timestamp;}}
 const root={ShitouScanPolicy5328:P,loadMarketBundleFromWorkerV3766:async(_path,options)=>{workerCalls++;assert.equal(options.researchOnly,true);if(workerBundle)return {map:new Map(snapshot.rows.map(q=>[q.code,q])),sectorMap:new Map(),meta:{targetTradeDate:day,completedTradeDate:day,marketCalendar:snapshot.marketCalendar},exclusionStatus:snapshot.exclusionStatus};throw Error('測試：兩市場日期尚未對齊');},fetch:async(url)=>{
  if(url.includes('/index/TAIEX.json')){calendarRequests++;if(calendarUnavailable||(localCalendarUnavailable&&url.startsWith('./')))return {ok:false};return {ok:true,json:async()=>structuredClone(index)};}
  marketRequests++;return {ok:true,json:async()=>structuredClone(snapshot)};
 },location:{protocol:'https:'},document:{querySelector:()=>null,createElement:()=>({}),head:{appendChild(){}}},AbortSignal,Date:FixedDate,Intl,URL,Map,Promise,setTimeout:()=>{throw Error('單股研究不可走掃描器的10秒/20秒等待');}};
 vm.runInNewContext(source,root);return {root,counts:()=>({workerCalls,marketRequests,calendarRequests}),day};
}
function query(x){return x.root.loadMarketBundleFromWorkerV3766('?market=ALL_STOCKS',{researchOnly:true});}
test('same-day official static snapshot passes independently verified annual calendar',async()=>{const x=setup(),b=await query(x);assert.equal(b.meta.source,'GITHUB_SNAPSHOT_FALLBACK');assert.equal(b.meta.targetTradeDate,x.day);assert.equal(b.meta.marketCoverageReady,true);assert.equal(b.map.size,saved.rows.length);assert.deepEqual(x.counts(),{workerCalls:1,marketRequests:2,calendarRequests:1});});
test('2026 Christmas closure and weekend retain 12/24 despite sparse 2026 emergency closure metadata',async()=>{for(const t of ['2026-12-25T10:00:00Z','2026-12-26T10:00:00Z','2026-12-27T10:00:00Z','2026-12-28T08:00:00Z']){const b=await query(setup({now:t}));assert.equal(b.meta.expectedTradeDate,'2026-12-24');assert.equal(b.meta.twseQuoteDate,b.meta.tpexQuoteDate);}});
test('next regular session after 17:35 rejects the old snapshot',async()=>{await assert.rejects(query(setup({now:'2026-12-28T09:36:00Z'})),/收到 2026-12-24／預期 2026-12-28/);const b=await query(setup({day:'2026-12-28',now:'2026-12-28T09:36:00Z'}));assert.equal(b.meta.expectedTradeDate,'2026-12-28');});
test('cross-year holiday uses verified dual-exchange next-year coverage',async()=>{for(const t of ['2027-01-01T09:36:00Z','2027-01-02T09:36:00Z','2027-01-04T09:34:00Z']){const b=await query(setup({day:'2026-12-31',now:t}));assert.equal(b.meta.expectedTradeDate,'2026-12-31');}await assert.rejects(query(setup({day:'2026-12-31',now:'2027-01-04T09:36:00Z'})),/預期 2027-01-04/);});
test('API next-year rollover with no verified next-year window fails closed',async()=>{const index=structuredClone(indexFixture);delete index.tradingCalendar.nextYearEvidence;index.tradingCalendar.dates=index.tradingCalendar.dates.filter(d=>d.startsWith('2026'));await assert.rejects(query(setup({day:'2026-12-31',now:'2027-01-01T10:00:00Z',index})),/未涵蓋所需日期/);});
test('expired next-year window does not guess trading days',async()=>{await assert.rejects(query(setup({day:'2027-01-29',now:'2027-02-01T10:00:00Z'})),/未涵蓋所需日期/);});
test('malformed or partial calendar cannot validate earlier quotes',async()=>{for(const mutate of [c=>{c.sourceSha256='bad';},c=>{c.dates=c.dates.filter(d=>d>='2026-12-01');},c=>{c.dates.reverse();},c=>{delete c.nextYearEvidence;}]){const index=structuredClone(indexFixture);mutate(index.tradingCalendar);await assert.rejects(query(setup({now:'2026-12-26T10:00:00Z',index})),/缺少可核對的官方交易日曆/);}});
test('calendar fetch may use fixed canonical fallback; missing both rejects holiday snapshot',async()=>{const x=setup({now:'2026-12-26T10:00:00Z',localCalendarUnavailable:true});assert.equal((await query(x)).meta.expectedTradeDate,'2026-12-24');assert.equal(x.counts().calendarRequests,2);await assert.rejects(query(setup({now:'2026-12-26T10:00:00Z',calendarUnavailable:true})),/缺少可核對的官方交易日曆/);});
test('without calendar only actual complete same-day quote after cutoff passes',async()=>{const b=await query(setup({calendarUnavailable:true}));assert.equal(b.meta.targetTradeDate,'2026-12-24');await assert.rejects(query(setup({calendarUnavailable:true,now:'2026-12-24T09:34:00Z'})),/缺少可核對的官方交易日曆/);await assert.rejects(query(setup({day:'2026-12-25',now:'2026-12-25T10:00:00Z'})),/預期 2026-12-24/);});
test('conflicting closure announcement fails closed instead of guessing',async()=>{await assert.rejects(query(setup({now:'2026-12-26T10:00:00Z',closureConflict:true})),/官方開休市公告衝突 2026-12-24/);});
test('never upgrades inconsistent market dates, coverage or exclusion status',async()=>{for(const marketMutate of [s=>{s.rows[0].quoteDate='20261223';},s=>{s.marketCoverageReady=false;},s=>{s.tradeDate='20261223';}])await assert.rejects(query(setup({marketMutate})),/行情還沒確認完整/);});
test('Worker holiday response already on correct completed session is not reloaded',async()=>{const x=setup({workerBundle:true,now:'2026-12-25T10:00:00Z'});const b=await query(x);assert.equal(b.meta.targetTradeDate,'2026-12-24');assert.equal(x.counts().marketRequests,0);});
test('verified newer session cannot fall back to a stale Worker result',async()=>{await assert.rejects(query(setup({workerBundle:true,now:'2026-12-28T09:36:00Z'})),/收到 2026-12-24／預期 2026-12-28/);});
