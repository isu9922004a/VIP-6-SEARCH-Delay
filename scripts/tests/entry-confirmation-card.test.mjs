import test from 'node:test';
import assert from 'node:assert/strict';
import {beginnerEntryHint as hint} from '../../stock-entry-hint-v964.mjs';
const input={raw:{close:101},guard:{close:101,priorHigh:100,breakout:true,watch:false,reasons:[]},eligibleEvidence:true,levels:[{id:'RETEST',triggerPrice:102,stopPrice:98,actionState:'WAIT_CLOSE'}],light:{state:'NEAR'}};
const body=r=>r.lines.join('\n');
test('original paired levels, opening caution and close confirmation',()=>{
 const r=hint(input);assert.equal(r.state,'WAIT');
 assert.match(body(r),/100.00 元/);assert.match(body(r),/104.50 元/);assert.match(body(r),/等收盤確認價：102.00 元；原防守參考：98.00 元/);
});
test('blocked risk only observation, never a buy point',()=>{
 const r=hint({...input,levels:[{...input.levels[0],actionState:'NO_ENTRY',stopTooFar:true}]});
 assert.equal(r.state,'NO_CHASE');assert.match(body(r),/僅觀察價/);assert.doesNotMatch(body(r),/等收盤確認價：102/);
});
test('missing evidence and incomplete pairs do not invent prices',()=>{
 assert.equal(hint({...input,eligibleEvidence:false}).state,'PENDING');
 assert.doesNotMatch(body(hint({...input,eligibleEvidence:false})),/98.00|102.00/);
 const r=hint({...input,levels:[{id:'RETEST',triggerPrice:102,stopPrice:null}]});
 assert.match(body(r),/先不自行猜價/);assert.doesNotMatch(body(r),/102.00/);
});
test('missing formal light never promotes reference to confirmation',()=>{
 assert.match(body(hint({...input,light:null})),/僅觀察價/);
 assert.doesNotMatch(body(hint({...input,light:null})),/等收盤確認價：102/);
});
