import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {currentCompletedDate,longDailyContext,longPlanDetails} from '../../stock-long-context-v956.mjs';
import {daytradeCardsForStock} from '../../stock-daytrade-pricecards-ui.mjs';
const read=p=>fs.readFileSync(new URL('../../'+p,import.meta.url));
const rawBytes=read('data/research/2026-12-18/2352.json'),raw=JSON.parse(rawBytes);
// Pin the historical digest recorded by the verified 2026-12-18 manifest
// (main 3ad2f3a), not the rolling latest manifest. Date-gate fixture
// uses the actual three exchange session dates around that weekend.
const pinnedRawSHA='56d79b6ced5a3fff5fd7050967442d2003c1cd765cb580b10533687228b7730c';
const index={symbol:'TAIEX',completed:true,closeDate:'2026-12-18',tradingCalendar:{verified:true,coverageYear:'2026',dates:['2026-12-17','2026-12-18','2026-12-21']}};
const market=JSON.parse(read('data/market/archive/2026-12-18.json')),date=raw.closeDate,q=market.rows.find(x=>x.code===raw.stock);
test('real official daily archive and current-day quote: numeric MA distance, no invented five-point model',()=>{
 assert.equal(createHash('sha256').update(rawBytes).digest('hex'),pinnedRawSHA);
 const result=longDailyContext(raw,{date,quote:q});
 assert.ok(result);assert.match(result.lines.join(' '),/收盤距5日均價/);assert.match(result.lines.join(' '),/未還原/);
 assert.ok(!result.lines.join(' ').includes('日K五點位'));
 const ma5=raw.canonicalBars.slice(-5).reduce((n,x)=>n+x.close,0)/5;
 assert.ok(result.lines[0].includes(((q.close/ma5-1)*100).toFixed(2)+'%'));
 assert.equal(longDailyContext(raw,{date:'2026-12-21',quote:q}),null);
 assert.equal(longDailyContext(raw,{date,quote:{...q,close:q.close+1}}),null);
 const broken=structuredClone(raw);broken.canonicalBars.at(-2).close++;
 assert.equal(longDailyContext(broken,{date,quote:q}),null);
});
test('today gate: weekends accept latest completed session; next trading day rejects stale index',()=>{
 assert.equal(currentCompletedDate(index,new Date('2026-12-18T09:00:00Z')),date);
 assert.equal(currentCompletedDate(index,new Date('2026-12-20T09:00:00Z')),date);
 assert.equal(currentCompletedDate(index,new Date('2026-12-21T09:00:00Z')),null);
 assert.equal(currentCompletedDate({...index,tradingCalendar:{...index.tradingCalendar,verified:false}},new Date('2026-12-18T09:00:00Z')),null);
});
test('cost-aware plan exactly reproduces archived assumption and never invents a target',()=>{
 const entry=100,stop=99,target=104,noChase=100,buy=entry*(1+.001425+.0005),sell=x=>x*(1-.001425-.0015-.0005);
 const netRisk=(buy-sell(stop))/buy,netReward=(sell(target)-buy)/buy,netRR=netReward/netRisk;
 const row={entry,stop,target,noChase,netRisk,netReward,netRR,code:q.code,name:q.name,date};
 const plan=longPlanDetails(row);assert.ok(plan);assert.match(plan.lines.join(' '),/試算每張/);assert.match(plan.lines.join(' '),/實際費率及成交可能不同/);
 for(const bad of [{...row,target:undefined},{...row,netRR:999},{...row,noChase:105},{...row,stop:100},{...row,entry:100.05}])assert.equal(longPlanDetails(bad),null);
 const long={date,candidates:[row],auditRows:[]};
 assert.equal(daytradeCardsForStock(raw,market,{long},false)[0].plan,undefined);
 assert.deepEqual(daytradeCardsForStock(raw,market,{long},true)[0].plan,plan);
});
