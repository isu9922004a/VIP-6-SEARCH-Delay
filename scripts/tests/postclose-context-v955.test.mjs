import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {postcloseContext,trendSmoothness,confirmedPivots,verifiedPriceWindow} from '../../postclose-context-v955.mjs';
import {stockEntryLevels} from '../../stock-entry-levels.mjs';
import {buildPatternConfirmationProgress} from '../../pattern-confirmation-progress-v1.mjs';
import Structure from '../../structure-context-v1.js';
const raw=JSON.parse(fs.readFileSync(new URL('../../data/research/2026-12-18/2330.json',import.meta.url)));
const index=JSON.parse(fs.readFileSync(new URL('../../data/index/TAIEX.json',import.meta.url)));
function bars(values){return values.map((close,i)=>({date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),open:close-0.5,high:close+1,low:close-1,close,volume:1000}));}
test('SNR smoothness and TNR never imply bullish direction',()=>{
 const up=trendSmoothness(bars(Array.from({length:17},(_,i)=>50+i)));
 assert.deepEqual([up.snr,up.tnr,up.direction,up.quality],[1,1,'UP','SMOOTH']);
 const down=trendSmoothness(bars(Array.from({length:17},(_,i)=>100-i)));
 assert.deepEqual([down.snr,down.tnr,down.direction,down.quality],[1,1,'DOWN','SMOOTH']);
 const alternating=trendSmoothness(bars(Array.from({length:17},(_,i)=>50+i%2)));
 assert.equal(alternating.quality,'NOISY');
 assert.equal(trendSmoothness(bars(Array.from({length:17},()=>50))),null);
 assert.equal(trendSmoothness(bars(Array.from({length:14},(_,i)=>50+i))),null);
 const b=bars(Array.from({length:15},(_,i)=>50+i));assert.equal(trendSmoothness(b).acceleration,null);
});
test('pivot remains unavailable until five subsequent completed bars, ties cannot make unique peak',()=>{
 const b=bars([100,101,102,103,104,120,114,113,112,111,110,109]);
 assert.ok(!confirmedPivots(b.slice(0,10)).some(p=>p.price===121));
 assert.deepEqual(confirmedPivots(b.slice(0,11)).find(p=>p.kind==='HIGH'),{kind:'HIGH',price:121,pivotDate:b[5].date,confirmedAt:b[10].date,window:5});
 b[6].high=121;assert.ok(!confirmedPivots(b).some(p=>p.price===121));
});
test('actual 2330 official raw archive explicitly flags unknown historical corporate actions',()=>{
 const before=structuredClone(raw);
 const x=postcloseContext(raw);assert.equal(x.state,'RAW_REFERENCE_ONLY');
 assert.equal(x.smoothness.quality,null);assert.equal(x.levels,null);
 assert.match(x.lines.join(' '),/除權息待核對/);
 assert.deepEqual(raw,before);
 for(const mutate of [r=>r.canonicalBars.at(-1).close++,r=>r.tradingCalendar.dates.splice(-2,1),
  r=>r.officialArchiveEvidence.sourceDays.push(r.officialArchiveEvidence.sourceDays.at(-1)),
  r=>r.dailySeriesMeta.lastDate='2026-12-17',r=>r.corporateActionUnresolved=true]){
  const copy=structuredClone(raw);mutate(copy);assert.equal(postcloseContext(copy).state,'DATA_INSUFFICIENT');
 }
});
test('index is independently validated, point levels have dates and old ranges never count as current',()=>{
 // A current index can have a real box. Exercise an explicitly older research date.
 const prior=index.dailySeries.at(-2).date;
 const research=Structure.confirmationResearch(index);
 const x=postcloseContext(index,{index:true,rangeResearch:{...research,date:prior}});
 assert.equal(x.state,'RESEARCH_ONLY');assert.equal(x.date,index.closeDate);
 assert.equal(x.range,null);assert.match(x.lines.join(' '),/點/);
 assert.equal(postcloseContext({...index,market:'TPEX_INDEX'},{index:true}).state,'DATA_INSUFFICIENT');
 assert.equal(postcloseContext({...index,sourceReceipt:null},{index:true}).state,'DATA_INSUFFICIENT');
});
test('current source-qualified box invalidation is dated and uses frozen boundary, not a buy point',()=>{
 const date=index.closeDate, r={state:'RESEARCH_ONLY',date,range:{asOf:date,boxLow:index.close-200,boxHigh:index.close+200,
  boxStartDate:'2026-11-20',boxEndDate:'2026-12-10',direction:'UP',failureDate:date}};
 const x=postcloseContext(index,{index:true,rangeResearch:r});assert.match(x.range.state,/原突破失效/);
 assert.match(x.lines.join(' '),/原突破失效/);
 assert.equal(postcloseContext(index,{index:true,rangeResearch:{...r,date:'2026-12-17'}}).range,null);
});
test('display-only invalidation never issues a replacement buy price',()=>{
 const o=stockEntryLevels({state:'RESEARCH_ONLY',scenarios:[{id:'BREAKOUT',signalStatus:'INVALIDATED'}]});
 assert.deepEqual([o[0].actionState,o[0].triggerPrice,o[0].stopPrice],['CANCELLED',null,null]);
 const x=buildPatternConfirmationProgress({date:'2026-12-18',close:102,dataVerified:true,breakout:{date:'2026-12-16',level:100,status:'lost'}});
 assert.match(x.lines[0],/原計畫取消/);
});
