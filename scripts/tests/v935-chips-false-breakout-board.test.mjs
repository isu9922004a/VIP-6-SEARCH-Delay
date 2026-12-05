import test from 'node:test';
import assert from 'node:assert/strict';
import {falseBreakBoardSchema,outcomes,verifyFalseBreakBoard} from '../../chips-false-breakout-v935.mjs';

const dates=['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04'],tradeDate=dates.at(-1),priorDate=dates.at(-2);
const health={latest:tradeDate,chipsDate:tradeDate};
const counts=Object.fromEntries(outcomes.map(k=>[k,0]));
const alert={code:'9001',name:'測試',sector:'半導體業',todaySha:'a'.repeat(64),priorSha:'b'.repeat(64),exRightsSha:'c'.repeat(64),
  eventDate:dates[2],lifeDate:'2026-11-30',flags:['突破日相對量低於0.8倍'],
  raw:{age:2,priorClose:105,close:97,neckline:104,life:98,relativeVolume:1.24,priorRisk:'medium',threeDay:'pending'}};
const board={schema:falseBreakBoardSchema,tradeDate,priorDate,cohort:3,alerts:[alert],
 counts:{...counts,WARNING:1,ARCHIVE_UNVERIFIED:1,EX_RIGHTS_EVENT_EXCLUDED:1}};
const parent={dates,sectors:[{name:'半導體業'}],tradeDate,cohort:3,falseBreak:board};
test('warning requires dated prior and current seals; unknowns and actions remain separate from checked alerts',()=>{
 assert.equal(verifyFalseBreakBoard(parent,health),board);
 assert.equal(verifyFalseBreakBoard({...parent,falseBreak:{...board,alerts:[{...alert,raw:{...alert.raw,close:99}}]}},health),null);
 assert.equal(verifyFalseBreakBoard({...parent,falseBreak:{...board,counts:{...board.counts,ARCHIVE_UNVERIFIED:0}}},health),null);
 assert.equal(verifyFalseBreakBoard(parent,{...health,latest:'2026-12-07'}),null);
});
test('asset can explicitly count all data as unverified without representing those as non-triggers',()=>{
 const b={...board,alerts:[],counts:{...counts,ARCHIVE_UNVERIFIED:3}};
 assert.equal(verifyFalseBreakBoard({...parent,falseBreak:b},health),b);
 assert.equal(b.counts.NO_TRIGGER,0);
});
