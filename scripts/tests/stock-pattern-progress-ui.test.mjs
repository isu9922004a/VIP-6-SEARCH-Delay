import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {patternProgress,verifiedHookFromBoard} from '../../stock-pattern-progress-ui.mjs';
import {verifiedPattern} from '../../stock-breakout-v951.mjs';
const raw=JSON.parse(readFileSync(new URL('../../data/research/2026-12-18/6887.json',import.meta.url)));
const date=raw.closeDate,sha='a'.repeat(64);
const market={tradeDateIso:date,marketCoverageReady:true,contentSha256:sha,rows:[
 {...raw.canonicalBars.at(-1),code:raw.stock,market:raw.market,quoteDate:'20261218',volumeUnit:'shares'}]};
const hook={code:'6887',market:'TWSE',close:25.9,ma10:24.83,priorLow:24.55,priorMa10:24.63,priorHigh:25.2,peakHigh:26};
const board={schema:'N_HOOK_MA10_V1',asOf:date,marketSha256:sha,universe:1,evaluated:1,complete:true,candidates:[hook]};
const app=(next=board)=>({fetch:async url=>({ok:true,json:async()=>String(url).includes('/n-hook/')?next:market})});
test('6887 uses the published hook, verified candles, exact date, and withholds unverified volume comparisons',async()=>{
 const p=verifiedPattern(raw,date),progress=await patternProgress(app(),raw,p);
 assert.equal(progress.status,'hook-above-prior-high');
 assert.match(progress.lines.join('\n'),/高點 25\.20 元.*還沒站上這一波前高 26 元/);
 assert.match(progress.lines.join('\n'),/成交量統計口徑待核對。收盤比前一個交易日高/);
 assert.doesNotMatch(progress.lines.join('\n'),/0\.68 倍|比前一個交易日多/);
 assert.match(progress.lines.join('\n'),/10 天均價 24\.83/);
 assert.deepEqual(progress.levels.map(l=>[l.id,l.date,l.price]),[
  ['prior-low','2026-12-17',24.55],['prior-ma','2026-12-17',24.63],
  ['prior-high','2026-12-17',25.2],['swing-high','2026-12-10',26],
 ]);
 assert.equal(progress.close,raw.close);
});
test('missing, mismatched, stale or duplicated board data never confers hook status',async()=>{
 for(const bad of [{...board,asOf:'2026-12-17'},{...board,marketSha256:'b'.repeat(64)},
  {...board,candidates:[]},{...board,candidates:[hook,hook]},{...board,candidates:[{...hook,priorHigh:24.9}]}]){
  assert.equal(verifiedHookFromBoard(raw,bad,market),null);
  const result=await patternProgress(app(bad),raw,verifiedPattern(raw,date));
  assert.ok(!result.status.startsWith('hook-'));
 }
});
test('unverified series returns a pending state instead of a failed pattern',async()=>{
 const copy=structuredClone(raw);
 copy.tradingCalendar.dates.splice(copy.tradingCalendar.dates.indexOf('2026-12-17'),1);
 const result=await patternProgress(null,copy,verifiedPattern(copy,date));
 assert.equal(result.status,'unverified');
 assert.deepEqual(result.levels,[]);
});
test('6887 shows its exact prior-five ratio only with complete matching scoped evidence',async()=>{
 const full='TWSE_REGULAR_ODD_AFTER_HOURS_WITH_BLOCK', copy=structuredClone(raw);
 const days=copy.officialArchiveEvidence.sourceDays, needed=new Set(copy.canonicalBars.slice(-6).map(bar=>bar.date));
 for(const day of days)if(needed.has(day.date)){day.volumeScope=full;day.volumeScopeVerified=true;}
 const p=verifiedPattern(copy,date);
 assert.match((await patternProgress(app(),copy,p)).lines.join('\n'),/0\.68 倍.*收盤比前一個交易日高/);
 days.push({...days.find(day=>day.date===date)});
 assert.match((await patternProgress(app(),copy,p)).lines.join('\n'),/成交量統計口徑待核對/);
});
