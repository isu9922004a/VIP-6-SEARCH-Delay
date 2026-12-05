import assert from 'node:assert/strict';
import test from 'node:test';
import Fixture from '../research-fixtures.cjs';
import {evaluateBreakoutEvidenceV935} from '../v935-offline-worker-breakout.mjs';
import {buildFalseBreakEvidence,evaluateFalseBreakRule} from '../v935-chips-false-breakout.mjs';

test('existing Worker evidence cannot see bars beyond the requested completed date',()=>{
 const bars=Fixture.bars(90),today=bars.at(-1).date,yesterday=bars.at(-2).date;
 const h=evaluateBreakoutEvidenceV935(bars,today);
 assert.equal(h.latestRelativeVolume.relativeVolume20,1);
 assert.equal(evaluateBreakoutEvidenceV935(bars,yesterday),null);
 assert.equal(evaluateBreakoutEvidenceV935([...bars.slice(0,-1),{...bars.at(-1),volume:0}],today),null);
 assert.equal(buildFalseBreakEvidence({}).state,'ARCHIVE_UNVERIFIED');
});
test('existing three-day rule follows the previously dated price level, not a new intraday level',()=>{
 const bars=Fixture.bars(88),event={date:bars.at(-2).date,B:99.5};
 assert.equal(evaluateBreakoutEvidenceV935(bars,bars.at(-1).date,event).priorThreeDay.status.key,'pending');
 const tail={...bars.at(-1),close:99};
 const result=evaluateBreakoutEvidenceV935([...bars.slice(0,-1),tail],tail.date,event).priorThreeDay;
 assert.equal(result.status.key,'failed');
 assert.equal(result.bars[0].aboveB,true);
 assert.equal(result.bars[1].aboveB,false);
});
test('independent risk warning needs a known neckline, life line, weak evidence and a dated volume expansion',()=>{
 const raw={age:2,priorClose:105,close:97,neckline:104,life:98,relativeVolume:1.24,priorRisk:'medium',threeDay:'pending'};
 assert.equal(evaluateFalseBreakRule(raw),true);
 assert.equal(evaluateFalseBreakRule({...raw,life:97}),false);
 assert.equal(evaluateFalseBreakRule({...raw,relativeVolume:1.19}),false);
 assert.equal(evaluateFalseBreakRule({...raw,age:4}),false);
 assert.equal(evaluateFalseBreakRule({...raw,priorRisk:'low'}),false);
 assert.equal(evaluateFalseBreakRule({...raw,priorRisk:'low',threeDay:'failed'}),true);
 assert.equal(evaluateFalseBreakRule({...raw,life:null}),null);
});
