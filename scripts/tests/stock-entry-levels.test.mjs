import test from 'node:test';
import assert from 'node:assert/strict';
import {stockEntryLevels,stockEntryNotice} from '../../stock-entry-levels.mjs';
import {stockEntryLines} from '../../telegram-bot/stock-postclose.mjs';
import {htmlChunks} from '../../telegram-bot/transport-v930.mjs';

const plan = (id,triggerPrice,stop) => ({id,applicable:true,triggerPrice,signalStatus:'WAIT_TRIGGER',
 riskDecision:'ACCEPTABLE_FOR_EVALUATION',riskReward:{status:'KNOWN',stop},quality:{buffer:0.257,volumeStatus:'VERIFIED_SOURCE'}});
const model = (...scenarios) => ({state:'RESEARCH_ONLY',close:100,parameters:{volume:1.2,maxStopPct:8},chart:{basisVerified:true,calendarVerified:true},scenarios});

test('breakout and retest keep their own thresholds, buffered stop and beginner notes',()=>{
 const input=model(plan('BREAKOUT',102.5,98.7),plan('RETEST',99.75,96.4));
 const before=structuredClone(input);
 const [b,r]=stockEntryLevels(input);
 assert.deepEqual(input,before);
 assert.deepEqual([b.id,b.triggerPrice,b.stopPrice],['BREAKOUT',102.75,98.7]);
 assert.deepEqual([r.id,r.triggerPrice,r.stopPrice],['RETEST',100,96.4]);
 assert.match(b.confirmationText,/收盤要高於觸發價.*前 5 個交易日平均的 1.2 倍/);
 assert.match(r.confirmationText,/拉回前次突破.*收盤跌破停損參考價/);
 const text=stockEntryLines([b,r]).join('\n');
 assert.match(text,/突破｜買進觸發價：102\.75 元｜賣出停損參考價：98\.70 元/);
 assert.match(text,/回測｜買進觸發價：100 元｜賣出停損參考價：96\.40 元/);
 assert.ok(text.includes(stockEntryNotice));
 assert.equal(htmlChunks(text).length,1);
});

test('failed, incomplete, or already breached scenarios never borrow the other pair',()=>{
 const b=plan('BREAKOUT',103,97),r=plan('RETEST',101,99);
 for(const broken of [{...b,signalStatus:'INVALIDATED'},{...b,signalStatus:'FAILED_BREAKOUT'},
   {...b,riskReward:{status:'UNKNOWN'}},{...b,quality:{buffer:1,volumeStatus:'UNKNOWN'}},
   {...b,riskReward:{status:'KNOWN',stop:100.5}},{...b,quality:{buffer:NaN}},
   {...b,triggerPrice:95}]){
  const [invalid, valid]=stockEntryLevels(model(broken,r));
  assert.equal(invalid.triggerPrice,null);
  assert.equal(invalid.stopPrice,null);
  assert.equal(valid.stopPrice,99);
 }
 assert.equal(stockEntryLevels(model(b))[1].stopPrice,null);
 assert.deepEqual(stockEntryLevels(null).map(({triggerPrice,stopPrice})=>[triggerPrice,stopPrice]),[[null,null],[null,null]]);
});

test('technical levels can be shown for observation without suggesting an entry',()=>{
 const b=plan('BREAKOUT',112,96);
 const [wide]=stockEntryLevels(model(b));
 assert.match(wide.statusText,/停損參考價太遠，不宜當成買點/);
 const [unknown]=stockEntryLevels(model({...b,triggerPrice:102,riskDecision:'UNKNOWN',
  riskReward:{status:'UNKNOWN'},invalidationPrice:98}));
 assert.equal(unknown.stopPrice,98);
 assert.match(unknown.statusText,/只是觀察價/);
 assert.match(unknown.confirmationText,/用原計畫的失效線/);
 const wideText=stockEntryLines([wide,unknown]).join('\n');
 assert.match(wideText,/觀察價：112\.25 元｜失效參考：96 元\n  ・狀態：只是觀察價：從觸發價到停損參考價太遠，不宜當成買點。/);
 assert.match(wideText,/只是觀察價：上方空間或風險尚未確認，不宜當成買點。/);
 assert.equal(stockEntryLevels({...model(b),stage:'BEAR'})[0].triggerPrice,null);
 assert.equal(stockEntryLevels({...model(b),chart:{basisVerified:false,calendarVerified:true}})[0].triggerPrice,null);
});

test('December 11 archive: rejected breakout never erases or borrows a distinct retest',async()=>{
 const {readFileSync}=await import('node:fs');
 const {stockStage}=await import('../../telegram-bot/stock-postclose.mjs');
 const raw=JSON.parse(readFileSync(new URL('../../data/research/2026-12-11/1229.json',import.meta.url)));
 const [b,r]=stockEntryLevels(stockStage(raw,raw.closeDate));
 assert.equal(b.triggerPrice,null);
 assert.match(b.statusText,/收盤沒站穩/);
 assert.deepEqual([r.triggerPrice,r.stopPrice],[41.2,40.9]);
 assert.match(r.statusText,/只是觀察價/);
 assert.match(r.confirmationText,/拉回前次突破/);
});

test('preserve the signal phase when a hypothetical stop exceeds the configured limit',()=>{
 for(const signalStatus of ['WAIT_TRIGGER','PENDING_CONFIRMATION','CONFIRMED']){
  const scenario={...plan('BREAKOUT',99.75,91.99),signalStatus};
  const [wide]=stockEntryLevels(model(scenario));
  assert.equal(wide.triggerPrice,100);
  assert.equal(wide.maxStopPct,8);
  assert.equal(wide.stopTooFar,true);
  assert.equal(wide.signalStatus,signalStatus);
  assert.equal(wide.actionState,'NO_ENTRY');
  const [edge]=stockEntryLevels(model({...scenario,riskReward:{status:'KNOWN',stop:92}}));
  assert.equal(edge.stopTooFar,false);
  assert.equal(edge.actionState,signalStatus==='CONFIRMED'?'CLOSE_CONDITIONS_MET':'WAIT_CLOSE');
 }
});
